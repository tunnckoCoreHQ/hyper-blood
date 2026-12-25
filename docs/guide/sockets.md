---
description: Take a connection, get its messages, and send to one caller or to a room
---

# WebSockets

An operation takes the connection with `hyper.upgrade`. The service `hyper.Sockets` of your app gets the messages, and `hyper.SocketHub` sends:

```rust
@derive(hyper.Api)
pub shareable service Chat {
    @hyper.get(path: "/chat/{room}", stream: true, auth: true)
    fn chat(mut c: hyper.Ctx, room: str) -> http.Response
}

pub layer ChatLive: Chat {
    fn chat(mut c: hyper.Ctx, room: str) -> http.Response { hyper.upgrade(mut c, room) }
}

pub layer Room: hyper.Sockets needs { hyper.SocketHub } {
    fn opened(id: u64, key: str) { hyper.SocketHub.join(id, key) }
    fn message(id: u64, message: hyper.Message) {
        if message is .Text(text) { let _ = hyper.SocketHub.send(id, .Text("you said $text")) }
    }
    fn closed(id: u64) {}
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks, http.SseHub.None, hyper.Source.None, hyper.SocketHub.Memory, Room, ChatLive, Chat.App } {
        hyper.run_sockets(hyper.Serve { port: 3000 })?
    }
}
```

The plugins and `auth` run before the operation, so they guard a WebSocket as they guard any other route. The second argument of `hyper.upgrade` reaches `opened`. Pass what the connection needs, such as the caller or the room.

| Function | What it does |
| --- | --- |
| `SocketHub.send(id, message)` | Sends to one connection. `false` when it is gone. |
| `SocketHub.join(id, room)`, `leave` | Puts a connection in a room, or takes it out |
| `SocketHub.publish(room, message)` | Sends to everybody in the room, and says to how many. Any operation can call it. |
| `SocketHub.close(id)` | Ends the connection after what waits for it |

## Other origins

A browser sends its cookies with a WebSocket from any site. So `hyper.upgrade` answers `403` when the header `Origin` names another host than `Host`. The third argument lists the other origins that may connect:

```rust
hyper.upgrade(mut c, room, ["https://app.example.com"])
```

## What the server does by itself

- It joins the parts of a message, checks that text is UTF-8, and answers a ping.
- A message over 1 MiB ends the connection with the code `1009`.
- A caller that does not read loses its connection when 4 MiB wait for it.
- A quiet connection gets a ping after 30 seconds, and ends after 75 seconds without an answer.
- When the server stops, each connection gets the code `1001`.

## Test it

`hyper.testing.Sockets` plays the callers. It needs no server, no port and no waiting, and everything else is real: the plugins, the operation, your `hyper.Sockets` and the hub.

```rust
test "the room repeats what somebody says" {
    provide { hyper.SocketHub.Memory, Room, ChatLive, Chat.App } {
        let (chat, ada) = (hyper.testing.Sockets.new(), hyper.testing.known("ada"))
        let a = chat.connect(mut ada, hyper.testing.get("/chat/red"))
        chat.say(a, "hi")
        assert chat.heard(a) == [hyper.Message.Text("you said hi")]

        hyper.testing.get("/chat/red").websocket().send().expect_problem(401, "unauthorized")
    }
}
```

- `connect` sends the request of a [visitor](testing.md#visitors) with the headers of a WebSocket, and gives the id of the connection. The test fails when the app refuses it.
- `say(id, text)` and `send(id, message)` come from the caller.
- `heard(id)` gives what the caller got since the last time.
- `leave(id)` is a caller that goes away, and `is_open(id)` says whether the hub ended the connection.
- `Request.websocket()` adds the headers, for a test of a refusal.

## Limits

- **`message` must be quick.** One task calls it for every connection, one after the other. A slow call holds up the others, but not HTTP.
- **Not with `cert`.** On a server that speaks TLS by itself, a WebSocket gets `501`. Put a proxy in front.
- **One process.** `run_sockets` refuses [more than one child](server.md#more-than-one-child). A room does not reach the connections of another server.
- **No compression.** The server takes no extension.
- **A task of your own** beside `run_sockets` goes into [`hyper.stoppable`](server.md#a-task-beside-the-server).

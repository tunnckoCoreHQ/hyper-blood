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

`hyper.SocketHub` has the five functions of the table. So a test can write its own layer of it, call the layer of your `hyper.Sockets`, and look at what it sent:

```rust
pub layer Written: hyper.SocketHub needs { std.sys.Stdio } {
    fn send(id: u64, message: hyper.Message) -> bool { std.sys.Stdio.eprintln("$id: $message"); true }
    fn join(id: u64, room: str) {}
    fn leave(id: u64, room: str) {}
    fn publish(room: str, message: hyper.Message) -> u64 { 0 }
    fn close(id: u64) {}
}
```

The server does not run with such a layer. It needs `hyper.SocketHub.Memory`.

## Limits

- **`message` must be quick.** One task calls it for every connection, one after the other. A slow call holds up the others, but not HTTP.
- **Not with `cert`.** On a server that speaks TLS by itself, a WebSocket gets `501`. Put a proxy in front.
- **One process.** `run_sockets` refuses [more than one child](server.md#more-than-one-child). A room does not reach the connections of another server.
- **No compression.** The server takes no extension.
- **Start no task before `run_sockets`.** On Linux, a task thread that runs earlier takes a stop signal for itself, and the process then ends at once.

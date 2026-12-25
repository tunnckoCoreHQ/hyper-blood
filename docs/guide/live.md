---
description: Server-sent events, and a body that is made while it is sent
---

# Events and streams

An answer can stay open. Write `stream: true` on the route, and start the server with `hyper.run_live`. Without `stream: true` the caller gets `500`, and the problem says what is missing.

An operation with `stream: true` runs on the thread that reads and writes every socket, so it must return quickly. The others run on [workers](server.md#slow-operations).

## Events

The caller subscribes to a topic, and `hyper.publish` sends to everybody who did:

```rust
@derive(hyper.Api)
pub shareable service News {
    @hyper.get(path: "/news", stream: true)
    fn news(mut c: hyper.Ctx) -> http.Response

    @hyper.post(path: "/news", scopes: "news:write")
    fn post(text: Headline) -> u64
}

pub layer NewsLive: News needs { http.SseHub } {
    fn news(mut c: hyper.Ctx) -> http.Response {
        c.subscribe("news")
        hyper.events(mut c, [hyper.Event { data: "hello" }])
    }
    fn post(text: Headline) -> u64 { hyper.publish("news", hyper.Event.json(text)) }
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks, http.SseHub.Memory(http.SseHubConfig {}), hyper.Source.None, NewsLive, News.App } {
        hyper.run_live(hyper.Serve { port: 3000 })?
    }
}
```

The second argument of `hyper.events` goes to this caller at once. An idle stream gets a comment every 15 seconds, so that no proxy closes it.

A browser that loses the connection comes back with the `id` of the last event. `c.last_event_id()` reads it, so the operation can send what the caller missed.

`hyper.publish` answers how many callers get the event. One that reads too slowly is left out.

## A body in parts

`hyper.chunks(mut c, id, "text/csv")` answers with a body that a `hyper.Source` makes. The server asks for the next part when the caller took the last one, so a large export does not fill the memory:

```rust
pub layer Export: hyper.Source needs { Rows } {
    fn pull(id: u64, mut out: std.bytes.Bytes) -> http.PullStep {
        match Rows.next(id) {
            .Some(row) => { out.push_str(row); .More },
            .None => .Done,
        }
    }
    fn closed(id: u64) { Rows.close(id) }
}
```

It needs `hyper.run_live`. Another way to serve answers `501` with the code `no_streams`.

You choose the `id`, and it must be different for each open body. `closed` runs at the end, also when the caller leaves or a plugin sends another answer. `.Abort` breaks the body off, so the caller sees that it is not whole.

## Test it

`hyper.testing.Streams` plays the callers of an event stream, without a server and without waiting:

```rust
test "everybody hears the news" {
    provide { std.sys.Random.Live, http.SseHub.Memory(http.SseHubConfig {}), NewsLive, News.App } {
        let (news, ada) = (hyper.testing.Streams.new(), hyper.testing.Visitor {})
        let a = news.open(mut ada, hyper.testing.get("/news"))
        let _ = hyper.publish("news", hyper.Event { data: "rain" })
        assert news.heard(a) == [hyper.Event { data: "hello" }, hyper.Event { data: "rain" }]
    }
}
```

`heard(id)` gives the events since the last time, and `leave(id)` is a caller that goes away. A route without `stream: true` fails the test, as it fails on the server.

`hyper.call` gives the first events as text, and does not wait. For a body in parts, provide `hyper.HttpLive` and use `http.call_exchange`.

## Limits

- **The hub is in one process.** So `run_live` refuses [more than one child](server.md#more-than-one-child). With more than one server, an event reaches only the callers of the server that published it.
- **`pull` must not wait.** It runs on the thread of the sockets, so a slow `pull` stops every caller. Answer `.Wait` when nothing is ready.
- **An event has no `retry` field.** The browser decides how long it waits before it connects again.
- **`run_live` does not use `io_uring`.** Nor does `hyper.run`, except with `workers: 0`.

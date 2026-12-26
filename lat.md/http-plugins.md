# HTTP plugins

Each one is a folder of `pkg/hyper` with a layer `Plugin` that takes a `Config`. This page gives the reasons that their code cannot show.

## The headers of an answer

A header stands on the response or in the context, because an operation with a typed answer has no response to put it on. [[pkg/hyper/reply_header.blood]] is the only file that knows both places.

- One place would be simpler. But the inner app would then have to give its headers to the response, and a header of a plugin such as a policy of `csp` would replace the one of the operation. Today both go out, and a browser obeys the stricter one.
- Several lines of a header read as one, because HTTP says that they mean the same. A plugin that saw only the first `Vary` gave a MessagePack answer to a caller who asked for JSON.
- A header that is taken away leaves an empty entry, so a mark that a plugin outside set before still counts right.

## A bad config stops the start

A plugin compiles its config in a step of its layer, and that step fails with `hyper.BadConfig` from [[pkg/hyper/plugin.blood]]. The program then ends before it serves a request, so an unsafe setting never runs. Who writes the reason is in [[overview#Overview#The core#Why a start says its reason itself]].

### The settings of an operation

[[pkg/hyper/settings.blood]] reads what `@hyper.meta` says, once and for every plugin. The plugin gives a function for one operation, because Blood cannot keep a closure and a plugin has rules between its keys.

- The map of a plugin decides both who is guarded and who says so in the description. With a condition for each, the two had drifted apart: `circuit: ""` promised a failure and had no breaker.
- A key that no plugin knows is no error, because an app may write keys of its own. So a typo in the key itself is not found.

## Compression and BREACH

The attack needs a page of another site that makes the browser of a victim send requests with the victim's credentials. Only a cookie and basic auth go along without the page knowing them.

So [[pkg/hyper/compress/compress.blood]] skips a request that carries one of the two, and compresses for a bearer token. The operation decides otherwise with `@hyper.meta(compress: "always")`. An answer that is the same for every caller, such as a file, sets the variable `hyper.compress.PUBLIC`.

## MessagePack is JSON to the operation

[[pkg/hyper/msgpack/msgpack.blood]] writes the body as JSON behind the request, in the same buffer, and points the request at it. So the schema of the operation checks it, and no codec has to know a second format.

The server still owns the buffer, and it may hold the next request. The plugin puts every byte back before it returns.

## Static files and routes

A route wins over a file with the same path, which is the reverse of Hyper for Bun. A file that somebody uploads can then never replace an operation, and an API call asks the disk for nothing.

Blood opens a path, not a name inside an open folder. So [[pkg/hyper/static_files/static_files.blood]] resolves the real path, compares it with the folder, and opens it without following a link. A folder that is swapped between the two steps is not caught.

## The 304 keeps its headers

RFC 9110 asks for a few headers on a `304`. The plugin sends all that the `200` had, because the caller updates its stored copy with them, and `pkg/http` would otherwise add `Content-Type: text/plain`.

## Outbound sockets are not callers

`pkg/http` gives an app no address of the caller, so [[pkg/hyper_peers/peers.blood]] notes the last socket that the server used. A proxy or an exporter uses sockets of the same network.

So it counts only sockets that the server accepted, and forgets one when it closes. Without that, a pipelined request after a proxied one had the address of the server behind the proxy, or none.

## Two ways through the proxy

[[pkg/hyper/proxy/proxy.blood]] has a plugin for a target of the app, which may be private, and a function for a target of a caller, which may not. One function with an option would make the unsafe one a typo away.

The plugin refuses `%2f` and `%25` in a path. The server behind it can decode once more than this one, and then read `..` where this one read a name.

## Why OpenTelemetry is its own package

Blood fetches every package that `pkg/hyper` names, and each app approves what it may do. So an app without traces does not get `pkg/otel` and `pkg/metrics`.

`hyper_otel` names `hyper` without a source. Blood refuses a path in a package that it fetched, and finds a member of the same repo by its name. Its namespace is `hyper_otel` and not `hyper.otel`, because a fetched package may only use its own name.

The spans leave on a second thread, because a slow collector would hold the worker of a request, or the whole server without workers. The metrics are in the same package and not in `health`: both plugins measure the same request, and a probe has to stay open while the metrics do not.

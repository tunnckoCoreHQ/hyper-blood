# HTTP plugins

Each one is a folder of `pkg/hyper` with a layer `Plugin` that takes a `Config`. This page gives the reasons that their code cannot show.

## A bad config stops the start

A plugin compiles its config in a step of its layer, and that step fails with `hyper.BadConfig` from [[pkg/hyper/plugin.blood]]. The program then ends before it serves a request, so an unsafe setting never runs.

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

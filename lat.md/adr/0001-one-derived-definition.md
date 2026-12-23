# One derived definition

An API is a Blood `service` with one derive, and everything else reads the value that the derive writes. This is the decision that the rest of the repo depends on.

## What was decided

`@derive(hyper.Api)` writes the routes, the dispatcher and a `hyper.Spec`. `@derive(hyper.Schema)` writes the JSON codec, the description and the checks of a type.

- An output is a function from `hyper.Spec`, at run time. It needs no derive of its own, and it cannot disagree with the server.
- A plugin is a layer of `hyper.App` that needs `hyper.App`. The order in `provide` is from the inside to the outside.
- The dispatcher checks `auth` and `scopes` by itself, before it reads the input. An app that forgets its auth plugin answers `401`.
- A route id comes from the path of the service, so a plugin finds the operation of a request, and two APIs in one app do not have to agree on numbers.

## Why not http.Api

`pkg/http` has `@derive(http.Api)`, which also writes a router and a client. Its contract holds type names and no schemas, it refuses the parameters that it does not know, and it has no place for checks, scopes or plugins.

So `hyper.Api` writes its own dispatcher. It keeps the router, the server, the responses and the parsers of `pkg/http`.

## Why the schema writes the codec

A second derive cannot read the attributes of `std.Json`. With two derives, a renamed field would need the new name twice, and the description would be wrong when one is forgotten.

`hyper.Schema` therefore calls `std.meta.derive_json` with the same fields, and emits its result beside its own.

---
description: The OpenAPI document, the docs page and the schemas that hyper-blood writes from your definition
---

# OpenAPI and JSON Schema

The plugin `hyper.openapi.Serve` serves an OpenAPI document at `/openapi.json` and a docs page at `/docs`. Both come from the same definition as the server.

```rust
provide { std.sys.Host, BooksInMemory, Books.App, hyper.openapi.Serve(hyper.openapi.Options {}) } {
    hyper.serve(8080)?
}
```

The plugin describes the APIs inside it, so put it after every `App` and `Mount`.

## Options

| Option | Default | What it sets |
| --- | --- | --- |
| `version` | `.V3_1` | OpenAPI 3.1, or 3.2 with `.V3_2` |
| `servers` | None | The addresses of the API: `[hyper.openapi.Server { url: "https://api.example.com" }]` |
| `schemes` | What the auth plugins say, else a bearer token | The ways to sign in |
| `json_path` | `/openapi.json` | Where the document is |
| `docs_path` | `/docs` | Where the page is, or `""` for no page |

The title, the version and the description come from `@hyper.api(..)`.

### Ways to sign in

The definition says which operations need a caller, and not how the caller signs in. An auth plugin adds its way to the spec, so the document has it without an option. The option `schemes` takes its place. Each way opens an operation with `auth` or `scopes`:

```rust
hyper.openapi.Options { schemes: [
    hyper.Scheme { name: "token", proof: .Bearer { format: "JWT" } },
    hyper.Scheme { name: "session", proof: .ApiKey { at: .Cookie, name: "sid" } },
] }
```

The other ways are `.Basic`, `.OpenId { url: ".." }` and `.OAuth { metadata: "..", authorize: "..", token: "..", scopes: [("books:read", "Read books.")] }`. OpenAPI 3.1 has no field for the metadata URL of OAuth 2, so it is under `x-oauth2-metadata-url` there, and under `oauth2MetadataUrl` in 3.2.

## What is in the document

- Each operation has its parameters with their rules and defaults, its body, its reply, its tags and its scopes.
- Each failure is a response with the problem schema, its code and an example. The document adds the ones that the server answers with by itself: `400`, `401`, `403` and `415`.
- An operation with `hidden: true` is not in it, and neither is a type that only a hidden operation uses.
- OpenAPI 3.1 has no field for the method `QUERY`. Such an operation is under `x-query` there, and under `query` in 3.2.

`hyper.openapi.document(Books.spec(), options)` gives the same document as a `str`, for a file or a test.

## The docs page

The page is plain HTML. It has no script and loads nothing from another host, so it also has no form to try an operation. To do that, open `/openapi.json` in a tool such as Scalar or Swagger UI.

The page sends its own `Content-Security-Policy`, which allows only its style.

Put `Serve` after `hyper.csp.Plugin` in `provide`, so that the page keeps this policy. In the other order the policy of `hyper.csp` replaces it, and the page then shows without its style unless your policy allows it.

Everyone can read the document and the page. To close them, put a plugin that refuses the request around this one.

## JSON Schema

Every type with `@derive(hyper.Schema)` has a JSON Schema 2020-12. `hyper.openapi.whole_schema` holds the type and every type that it uses, in `$defs`:

```rust
let (ty, defs) = hyper.describe<NewBook>()
let schema = hyper.openapi.whole_schema(ty, defs)
std.sys.Stdio.write_out(std.json.encode(schema))?
```

`hyper.openapi.whole_object(fields, closed, defs)` does the same for an object that has no type, such as the arguments of a tool.

`hyper.openapi.json_schema(ty, defs, ref_prefix)` writes a named type as a reference that starts with your prefix. `hyper.openapi.def_schema(def, defs, ref_prefix)` writes the schema that the reference points to.

| Blood | JSON Schema |
| --- | --- |
| `u8`, `u16`, `u32`, `i32` | `integer` with the limits of the type |
| `u64`, `i64` | `integer` with the format `uint64` or `int64`, and no upper limit |
| `Option<T>` | `anyOf` of the type and `null` |
| `Vec<T>`, `Map<str, T>` | `array`, or `object` with `additionalProperties` |
| An enum of plain names | `string` with `enum` |
| An enum with `tag: "type"` | `oneOf`, and each variant has its name as the `const` of the key `type` |
| Any other enum | `oneOf` of `{"Name": {..}}` and `"Name"` |
| `std.json.Value` | A schema that accepts every value |

A tagged union has no OpenAPI `discriminator`, because that needs a named schema for each variant. The `const` says the same to a validator.

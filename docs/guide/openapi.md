---
title: OpenAPI and JSON Schema
description: The schemas that hyper-blood writes from your types
---

# OpenAPI and JSON Schema

Every type with `@derive(hyper.Schema)` has a JSON Schema 2020-12. It comes from the same definition as the JSON codec and the checks, so it says what the server reads and writes.

## A schema that stands alone

`hyper.openapi.whole_schema` holds the type and every type that it uses, in `$defs`:

```rust
let (ty, defs) = hyper.describe<NewTodo>()
let schema = hyper.openapi.whole_schema(ty, defs)
std.sys.Stdio.write_out(std.json.encode(schema))?
```

## A schema inside your own document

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

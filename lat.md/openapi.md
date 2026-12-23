# OpenAPI

The folder `pkg/hyper/openapi` turns the spec into documents. It reads `hyper.Spec` and `hyper.Defs`, and it needs nothing from the derives.

## One place for JSON Schema

[[pkg/hyper/openapi/schema.blood]] is the only code that writes JSON Schema. The OpenAPI document and the MCP tools both use it, with a different prefix for the references.

A named type is always a reference, because a type can contain itself. The caller chooses the prefix and puts the definitions where the prefix points.

A schema leaves out what it cannot say exactly. A 64-bit integer has no upper limit, because most readers of JSON hold that number as a rounded float.

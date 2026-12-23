# OpenAPI

The folder `pkg/hyper/openapi` turns the spec into documents. It reads `hyper.Spec` and `hyper.Defs`, and it needs nothing from the derives.

## One place for JSON Schema

[[pkg/hyper/openapi/schema.blood]] is the only code that writes JSON Schema. The OpenAPI document and the MCP tools both use it, with a different prefix for the references.

A named type is always a reference, because a type can contain itself. The caller chooses the prefix and puts the definitions where the prefix points.

A schema leaves out what it cannot say exactly. A 64-bit integer has no upper limit, because most readers of JSON hold that number as a rounded float.

## The document is made once

The plugin [[pkg/hyper/openapi/serve.blood]] writes both texts when the app starts, and each request gets a copy. The answer has an `ETag` and `no-cache`, so a new release shows at once.

In a layer, a `let` can only be one direct call. That is why the plugin makes each text in a function of its own.

## The docs page has no script

A page such as Scalar needs a script from a CDN and an inline script, and an app with a strict policy would have to open it for them. The page of this repo is plain HTML with one style, and its own policy names the hash of that style.

The page never replaces the policy of the app. A browser applies every policy on a response, so the second one can only make the page stricter.

## What the document adds

The dispatcher answers some requests before the operation runs: bad input, an unknown caller, a missing scope or the wrong media type. The function `failures_of` in [[pkg/hyper/openapi/document.blood]] adds them, because the spec holds only the failures of the operation.

Two templates that differ only in the names of their parameters are one path in OpenAPI. The document then uses the names of the first one.

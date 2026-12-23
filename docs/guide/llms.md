---
title: llms.txt
description: The API in Markdown for language models
---

# llms.txt

The plugin `hyper.llms.Serve` serves your API in Markdown, in the format of [llmstxt.org](https://llmstxt.org). It comes from the same definition as the server.

```rust
provide { std.sys.Host, TodosInMemory, Todos.App, hyper.llms.Serve(hyper.llms.Options {}) } {
    hyper.serve(8080)?
}
```

| Path | What it holds |
| --- | --- |
| `/llms.txt` | One line for each operation, grouped by its first tag |
| `/llms-full.txt` | The parameters, bodies, replies, failures and types |

An operation with `hidden: true` is in neither. The plugin describes the APIs inside it, so put it after every `App` and `Mount`.

## Options

| Option | Default | What it sets |
| --- | --- | --- |
| `base_url` | None | The public address of the API. The link to the full reference starts with it. |
| `auth` | None | How to sign in, in Markdown |
| `links` | None | More links in the index: `[hyper.llms.Link { title: "OpenAPI", url: "/openapi.json" }]` |
| `sections` | None | Parts of your own at the end of both: `[hyper.llms.Section { title: "Limits", content: "Ten requests a second." }]` |
| `path` | `/llms.txt` | Where the index is |
| `full_path` | `/llms-full.txt` | Where the full reference is, or `""` for none |

Everyone can read both files. To close them, put a plugin that refuses the request around this one.

`hyper.llms.index(Todos.spec(), options)` and `hyper.llms.full(Todos.spec(), options)` give the same texts as a `str`.

# hyper-blood [![license](https://badgen.net/github/license/tunnckoCoreHQ/hyper-blood)](LICENSE)

[![depot ci](https://badgen.net/github/checks/tunnckoCoreHQ/hyper-blood/master?label=depot%20ci&icon=https://depot.dev/favicon-dark/favicon.svg)](https://github.com/tunnckoCoreHQ/hyper-blood/commits/master)

[Hyper](https://hyperjs.ai) for [Blood](https://blood-lang.org). You write one API definition, and it gives the server, OpenAPI, MCP tools, a CLI and typed clients.

> [!WARNING]
> **Do not use this in production.** Blood is a pre-alpha language, and its cryptography and TLS are unaudited. The sign-in parts of this library build on them. A runtime trap in a handler ends the whole server process.

```rust
@derive(hyper.Schema)
pub struct NewTodo {
    /// What to do.
    @hyper.Schema(min_len: 1, max_len: 200) pub title: str,
}

@derive(hyper.Api)
@hyper.api(title: "Todos", version: "1.0.0")
pub service Todos {
    /// Adds a todo.
    @hyper.post(path: "/todos", status: 201, tool: true)
    fn add(todo: NewTodo) -> Todo
}

pub fn main() fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, TodosInMemory, Todos.App } { hyper.serve(8080)? }
}
```

The whole app is in [`examples/todos`](examples/todos/main.blood).

**Thank you, [Depot CI](https://depot.dev/products/ci), for powering our builds and publishing.**

[Site](https://hyper-blood.wgw.lol) - [Docs](https://hyper-blood.wgw.lol/docs) - [Glossary](docs/reference/glossary.md) - [Knowledge base](lat.md/lat.md)

## Install

```sh
blood pkg add github:tunnckoCoreHQ/hyper-blood --path pkg/hyper --branch master
```

The page [Install](docs/guide/install.md) has the rest.

## Credit

[Hyper](https://github.com/pontusab/hyper) by Pontus Abrahamsson and Midday Labs is the framework that this one follows: its features, its safe defaults and the behavior in its tests. This is an independent rebuild for another language, and it shares no code with it.

## License

MIT. See [LICENSE](LICENSE).

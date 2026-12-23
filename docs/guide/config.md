---
title: Configuration
description: A typed configuration from the environment, checked once when the app starts
---

# Configuration

`hyper.env` reads the environment into a struct, before the app serves its first request:

```rust
@derive(hyper.Schema)
struct Config {
    @hyper.Schema(format: "secret") session_key: str,
    port: u16 = 3000,
    origins: Vec<str> = [],
    sentry_dsn: Option<str>,
}

pub fn main() -> u8 fails { std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        match move (try hyper.env<Config>()) {
            .Ok(config) => {
                provide { TodosInMemory, Todos.App } { hyper.run(hyper.Serve { port: config.port })? }
                0
            },
            .Err(wrong) => {
                std.sys.Stdio.eprintln("$wrong")
                1
            },
        }
    }
}
```

The field `session_key` reads the variable `SESSION_KEY`. An empty variable counts as missing. A list is one variable with commas, or a JSON list.

When something is wrong, the app does not start. The message names every variable at once, and it never shows a value, because it reaches the log:

```text
the environment does not fit the configuration
  SESSION_KEY: is required
  PORT: expected an integer of 0 or more
```

## Secrets

The format `secret` takes 32 characters or more, with at least 10 different ones. It refuses an empty variable, a short password, and one word repeated. It cannot tell whether a long text is random, so make one with `openssl rand -base64 32`.

Do not derive `Show` for a struct with a secret, and do not put it in an answer.

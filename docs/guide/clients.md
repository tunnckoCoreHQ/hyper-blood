---
title: Typed clients
description: A client for your API in TypeScript and Python, from the same definition as the server
---

# Typed clients

`hyper.client.generate` writes a client for your API as source files. It reads the spec, so the client has the same types, checks and failures as the server.

```rust
for file in hyper.client.generate(Todos.spec(), "typescript")? {
    std.sys.write_text(file.path, file.text)?
}
```

The third argument is `hyper.client.Options { package: "todos", base_url: "https://api.example.com" }`. Without a `package`, the title of the API names the file.

| Language | Name | Needs |
| --- | --- | --- |
| TypeScript | `typescript` | `fetch`: a browser, Node, Bun or Deno |
| Python | `python` | Python 3.12 and its standard library |

## What every client has

- **Types.** There is a type for each struct and enum. An integer of 64 bits keeps every digit.
- **Operations.** There is one method for each operation, grouped by API, with your doc comments.
- **Optional values.** A field or an argument with a default can be left out, and then the server fills it in.
- **Failures.** Each failure is an error of its own type, with its `status`, `code`, `message`, `fix` and `issues`. A failure that the client does not know is an `ApiError` with the code `unknown`.
- **Credentials.** A client sends a bearer token, a name and password, an API key or cookies. Give it a function when they change.
- **Your own transport.** You can replace the function that sends the request, for tests or for retries.

Operations with `hidden: true` stay out of every client, with the types that only they use.

A client does not follow a redirect, so your credentials never reach another host. A path parameter that is empty, `.` or `..` is refused before anything is sent, because a URL drops those and would reach another operation.

## TypeScript

```ts
import { Client, TodoMissingError } from "./todos.ts"

const api = new Client({ baseUrl: "http://localhost:8080", auth: { bearer: token }, timeout: 5_000 })

try {
  const todo = await api.todos.get({ id: 7n })
} catch (error) {
  if (error instanceof TodoMissingError) console.log(error.message)
}
```

A 64-bit integer is a `bigint`. To read one that a `number` can't hold, the runtime needs `JSON.parse` with source text, which Node 22 and Bun have. An older runtime throws instead of rounding the number.

A browser sends its own cookies and ignores the ones you set.

## Python

```python
import todos

api = todos.Client("http://localhost:8080", auth=todos.Auth(bearer=token), timeout=5)

try:
    todo = api.todos.get(7)
except todos.TodoMissingError as error:
    print(error.message)
```

The types pass `mypy --strict`. The client blocks while it waits. An answer that does not match the spec is an `ApiError` with the code `invalid_response`.

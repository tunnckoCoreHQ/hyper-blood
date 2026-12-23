# Command line

The folder `pkg/hyper/cli` makes the commands of an app and a CLI for an API. The page for users is [[docs/guide/cli.md]].

## The spec becomes a command tree

[[pkg/hyper/cli/commands.blood]] turns `hyper.Spec` into the `cli.Spec` of Blood's standard library at run time. The library then gives the help, the usage errors and the completions.

- `hyper.cli.client` and `hyper.cli.run` put the same commands at the root, one for each API. There is one path from flags to a request.
- The flags for the connection are on each API and not on the root, because `serve` and the other commands of an app talk to no server.
- `hyper.cli.run` refuses an API with the name of one of its own commands when it starts. Without that, one of the two would hide the other.
- The library lists all commands in one group, so `hyper.cli.run` splits the text of its help into the APIs and the commands of the app.
- The keys of the arguments are `p0` and `b0`, by place. The names that a user types can repeat in one operation, and the keys cannot.

## Checked twice

The CLI checks input with `hyper.internal.validate_at`, the function behind the `400` of the server. So both word a problem the same way. The server still checks everything, because anyone can send a request without this CLI.

## Secrets and the terminal

No message holds the URL, a header or a credential. An error of `pkg/http` holds the URL, so [[pkg/hyper/cli/output.blood]] words each kind of error itself.

Text from the server loses its control characters before it reaches a terminal, because an escape sequence can rewrite what the user sees. A pipe gets the bytes as they came.

## The entry is named run

Blood takes each function with the name `main` for the root of a program, and refuses a call to it. So the entry of an app binary is `hyper.cli.run`.

## The security check calls no operation

`audit` runs in the binary of the app, which may hold a real store. So it reads the spec, and its one request goes to a path that no operation has.

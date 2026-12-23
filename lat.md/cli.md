# Command line

The folder `pkg/hyper/cli` makes the commands of an app and a CLI for an API. The page for users is [[docs/guide/cli.md]].

## The spec becomes a command tree

[[pkg/hyper/cli/commands.blood]] turns `hyper.Spec` into the `cli.Spec` of Blood's standard library at run time. The library then gives the help, the usage errors and the completions.

- `hyper.cli.client` puts the operations at the root, and `hyper.cli.run` puts the same tree below `call`. There is one path from flags to a request.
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

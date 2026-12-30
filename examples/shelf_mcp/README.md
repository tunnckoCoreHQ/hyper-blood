# A bookshelf for an agent and a person

An AI agent works on the bookshelf over MCP, and a person keeps the last word. The agent changes a draft. The person reads the diff and merges it.

| | Tool of the agent | Who may do it |
| --- | --- | --- |
| Read the shelf and the diff | `books_list`, `books_diff` | Everybody |
| Change the draft, or drop its changes | `books_add`, `books_edit`, `books_remove`, `books_discard` | The agent with its key, and the person |
| Merge the draft | None | The person with a password, over HTTP |

Blood is pre-alpha, and nobody has audited its cryptography, so do not use this in production.

## Start it

Do this in the root of the repo. It makes the key of the agent in a file, asks for your password, and starts the server:

```sh
blood build shelf_mcp.main -o shelf
(umask 077 && openssl rand -base64 32 > shelf.token)
export SHELF_DB="$PWD/shelf.db" SHELF_TOKEN="$(cat shelf.token)"
read -rs SHELF_PASSWORD
SHELF_PASSWORD="$SHELF_PASSWORD" ./shelf serve
```

The password needs 12 characters or more. Your name is `ada`.

## Connect a client

Open a second terminal in the same folder, and give it the key but not the password:

```sh
export SHELF_DB="$PWD/shelf.db" SHELF_TOKEN="$(cat shelf.token)"
```

### Claude Code

Over HTTP. The single quotes keep the key out of `.mcp.json`, because Claude Code reads the variable itself:

```sh
claude mcp add --scope project --transport http shelf http://127.0.0.1:8080/mcp --header 'Authorization: Bearer ${SHELF_TOKEN}'
```

Or over standard input, where Claude Code starts a process of its own on the same file:

```sh
claude mcp add --scope project shelf -- "$PWD/shelf" mcp
```

Then start `claude` in this terminal. It asks once whether you trust the server.

### Codex

Over HTTP:

```sh
codex mcp add shelf --url http://127.0.0.1:8080/mcp --bearer-token-env-var SHELF_TOKEN
```

Or over standard input, in `~/.codex/config.toml`. Codex passes on only the variables that you name:

```toml
[mcp_servers.shelf]
command = "/path/to/shelf"
args = ["mcp"]
env_vars = ["SHELF_TOKEN", "SHELF_DB"]
```

## Let the agent work, then merge

Ask the agent: "Add the books Dune and Emma to the shelf, and mark Dune as read." Then read the diff. It has a `version`:

```sh
curl -s http://127.0.0.1:8080/draft
```

Merge that version. `curl` asks for the password:

```sh
curl -u ada http://127.0.0.1:8080/draft/merge --json '{"version":3}'
```

When the agent changed the draft after you read the diff, the answer is `409 draft_changed` and nothing is merged.

## What keeps the agent from the merge

- `merge` has no `tool: true`, so it is not in the list of tools, and a call by name is an unknown tool.
- The key of the agent has the scope `draft`. A merge needs the scope `merge`, so the key gets `403` over HTTP too.
- The process that a client starts over standard input does not know the password.

**This protects against the tools, not against your shell.** An agent that runs commands as your user can write to `shelf.db` and read the memory of your other programs. Run it as another user or in a container when that matters, and give it HTTP only.

## Limits

- There is one draft for all agents.
- The shelf and the draft are one entry in the store, so each change writes the whole shelf.

## Test it

```sh
blood test examples/shelf_mcp/main.blood
nix develop -c examples/shelf_mcp/run.sh
```

The script runs the official TypeScript SDK and the MCP Inspector against the shelf, over HTTP and over standard input. It needs Bun and `npx`.

# MCP

The output `hyper.mcp` gives the tools of an API to models. The user page is [[docs/guide/mcp.md]].

## One path to an operation

A tool call becomes a request in memory that goes through `hyper.App`. No code calls an operation on its own, so no plugin, guard or check can be missing.

[[pkg/hyper/mcp/tools.blood]] turns the arguments into values, [[pkg/hyper/request_writer.blood]] writes the request, and [[pkg/hyper/mcp/server.blood]] sends it. Before it sends, it asks the router where the path leads. An `id` of `secret` in `/orders/{id}` names the path of `/orders/secret`, which may be no tool, and the server refuses it.

The caller travels in two ways. Its headers go into the request, so an auth plugin inside finds it again, and what a plugin outside has set goes into the context.

## The transports

[[pkg/hyper/mcp/protocol.blood]] knows JSON-RPC and no transport. HTTP and standard input share it.

The HTTP server has no sessions, so each request stands alone and any copy of the app can answer it.

## The tools for the developer

An app has one MCP server. The flag `--dev` of `<app> mcp` adds three tools to it, for the coding agent of somebody who builds the app. They are in [[pkg/hyper/mcp/dev.blood]].

- **Never over HTTP:** the tools describe also the operations that are no tool. Over standard input the client started the process, so it can read the definition anyway. Only `serve_stdio` knows the tools, and neither `Server` nor the plugin `Mcp` has a switch that could turn them on by mistake.
- **A clash stops the start:** when an operation has the name of a developer tool, one would hide the other. So `--dev` refuses to start and names the operation, as `hyper.cli.run` does for its commands.

## The example with a draft

The app in `examples/shelf_mcp` keeps the merge from the agent in two places: the operation is no tool, and the key of the agent lacks its scope. One alone is not enough, because an agent with a key can also send a plain request.

The shelf and its draft are one entry in the store. A merge is then one `swap`, and the process that a client starts over standard input shares the file with the server.

The script [[examples/shelf_mcp/run.sh]] runs the official SDK and the MCP Inspector against it. It needs Bun and `npx`, so CI runs only the tests in Blood.

## The hook for authorization

MCP authorization belongs to the OAuth plugin. The function `challenge_response` and the option `resource_metadata` in [[pkg/hyper/mcp/mcp.blood]] are its place here.

With the option, a refused caller gets the HTTP status `401` or `403` with `WWW-Authenticate`, which makes a client sign in. Without it, the refusal is a tool error, because the client has nowhere to go.

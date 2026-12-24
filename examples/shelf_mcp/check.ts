// An agent and a person on one shelf, with the official SDK and the MCP Inspector, over HTTP and over standard input. `run.sh` starts it.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk@1.32.3/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk@1.32.3/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk@1.32.3/client/streamableHttp.js";

const { SHELF, SHELF_URL, SHELF_TOKEN, SHELF_PASSWORD, SHELF_DB, PATH } = process.env as Record<string, string>;
const TOOLS = ["books_list", "books_diff", "books_add", "books_edit", "books_remove", "books_discard"];
const agent = { Authorization: `Bearer ${SHELF_TOKEN}` };
const person = { Authorization: `Basic ${btoa(`ada:${SHELF_PASSWORD}`)}` };

const get = async (path: string) => (await fetch(SHELF_URL + path)).json() as Promise<any>;
const merge = (version: number, who: Record<string, string>) =>
  fetch(`${SHELF_URL}/draft/merge`, { method: "POST", headers: { "Content-Type": "application/json", ...who }, body: JSON.stringify({ version }) });

const transports = {
  http: new StreamableHTTPClientTransport(new URL(`${SHELF_URL}/mcp`), { requestInit: { headers: agent } }),
  // The process of the agent gets its key and never the password.
  stdio: new StdioClientTransport({ command: SHELF, args: ["mcp"], env: { PATH, SHELF_TOKEN, SHELF_DB } }),
};

for (const [name, transport] of Object.entries(transports)) {
  const client = new Client({ name: "check", version: "1.0.0" });
  await client.connect(transport);
  const call = async (tool: string, args = {}) => (await client.callTool({ name: tool, arguments: args })) as any;

  assert.deepEqual((await client.listTools()).tools.map((t) => t.name), TOOLS);
  const before = await get("/books");
  const added = await call("books_add", { body: { title: `Dune (${name})` } });
  const diff = (await call("books_diff")).structuredContent;
  assert.equal(diff.changes.length, 1);
  assert.equal(diff.changes[0].after.title, `Dune (${name})`);
  assert.deepEqual(await get("/books"), before, "the draft is not on the shelf");

  await assert.rejects(client.callTool({ name: "books_merge", arguments: { body: { version: diff.version } } }), /Unknown tool/);
  assert.equal((await merge(diff.version, agent)).status, 403);
  assert.equal((await merge(diff.version, {})).status, 401);

  await call("books_edit", { id: added.structuredContent.id, body: { read: true } });
  assert.equal((await merge(diff.version, person)).status, 409, "the draft changed after the diff");
  assert.equal((await merge((await get("/draft")).version, person)).status, 200);
  assert.equal((await get("/books")).length, before.length + 1);
  await client.close();
  console.log(`SDK over ${name}: ok`);
}

const inspector = async (...args: string[]) => {
  const p = Bun.spawn(["npx", "-y", "@modelcontextprotocol/inspector@2.20.0", "--cli", ...args], { env: process.env, stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  assert.equal(await p.exited, 0, err);
  return JSON.parse(out);
};
for (const [name, target] of Object.entries({ http: [`${SHELF_URL}/mcp`, "--transport", "http"], stdio: [SHELF, "mcp"] })) {
  assert.deepEqual((await inspector(...target, "--method", "tools/list")).tools.map((t: any) => t.name), TOOLS);
  assert.equal((await inspector(...target, "--method", "tools/call", "--tool-name", "books_list")).structuredContent.result.length, 2);
  console.log(`Inspector over ${name}: ok`);
}

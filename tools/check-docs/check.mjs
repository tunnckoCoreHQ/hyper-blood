#!/usr/bin/env node
// Checks each Blood block in docs/guide and the README, and runs the commands of the install page,
// in projects outside this repo.
//
//   node tools/check-docs/check.mjs     KEEP=1 prints the folder of the projects
//
// The project of the blocks is the one that docs/guide/install.md describes, with this checkout in
// place of GitHub. So the check also fails when a new user would have to guess a line of `package.blood`.
// A block is a part of a program: `names.blood` has the names that it does not write itself.

import { execFileSync, spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const here = import.meta.dirname
const root = resolve(here, "../..")
// The folder stays, so the next run has the store of this one. `tools/free-store.sh` deletes it.
const out = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), `hyper-blood/docs-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`)
const app = join(out, "app")
const lib = join(out, "lib")

const guide = join(root, "docs/guide")
const pages = ["README.md", ...readdirSync(guide).filter((x) => x.endsWith(".md")).sort().map((x) => `docs/guide/${x}`)]
const every = pages.flatMap(blocksOf)
// `::` is in no Blood code, so such a block is Rust.
const blocks = every.filter((b) => b.lang === "rust" && !b.code.some((x) => x.includes("::")))

function fail(message) {
  console.error(message)
  process.exit(1)
}

function blocksOf(page) {
  const found = []
  let open
  for (const [i, line] of readFileSync(join(root, page), "utf8").split("\n").entries()) {
    if (open && line === "```") {
      if (open.lang === "json") parseJson(open)
      found.push(open)
      open = undefined
    } else if (open) open.code.push(line)
    else if (line.startsWith("```")) open = { page, line: i + 2, lang: line.slice(3).trim(), code: [] }
  }
  return found
}

function parseJson({ page, line, code }) {
  try {
    JSON.parse(code.join("\n"))
  } catch (e) {
    fail(`${page}:${line}: ${e.message}`)
  }
}

// `names.blood`, as name -> { let, text }.
const names = new Map()
for (const item of readFileSync(join(here, "names.blood"), "utf8").split(/\n\n+/)) {
  const m = /^(?:pub )?(?:shareable )?(let|const|struct|enum|service|layer|fn) (\w+)/m.exec(item)
  if (m && !item.startsWith("//")) names.set(m[2], { let: m[1] === "let", text: item.trim() })
}

// The items that `text` needs, with the ones that those need, in the order of the file.
function needed(text) {
  const have = new Set()
  const visit = (code) => {
    const plain = code
      .replace(/"(?:[^"\\\n]|\\.)*"/g, (s) => (s.match(/\$\w+|\$\{[^}]*\}/g) ?? []).join(" "))
      .replace(/\/\/.*$/gm, "")
    for (const [name, item] of names) {
      // Not a field, a label or a part of a path: `x.token`, `token: "a"`.
      if (have.has(name) || !new RegExp(`(?<![\\w.])${name}\\b(?!:)`).test(plain)) continue
      if (new RegExp(`(?:const|struct|enum|service|layer|fn|let|for) ${name}\\b(?!\\.)|\\b${name}: `).test(text)) continue
      have.add(name)
      visit(item.text)
    }
  }
  visit(text)
  return [...names].filter(([name]) => have.has(name)).map(([, item]) => item)
}

const BASE = "std.sys.Host, std.os.Libc, std.Log.Null, hyper_awslc.Live, http.DnsLookup, http.ClientFetch(http.ClientFetchConfig {}), hyper.jose.Keys.Fixed(hyper.jose.KeySet.new())"

// The file of a block, and the line of the file that has the first line of the block.
function program(block, i) {
  const code = block.code.join("\n")
  const first = block.code.find((x) => x && !x.startsWith("//")) ?? ""
  let before = "", after = "", inTest = false
  if (/^@hyper\.(get|post|put|patch|delete|query)\(/.test(first)) {
    before = "@derive(hyper.Api)\npub shareable service Example {\n"
    after = "\n}"
  } else if (/^hyper\.(\w+\.)*[A-Z][\w.]*\(/.test(first)) {
    before = `provide {\n${BASE}, hyper.store.Memory(1024), BooksInMemory, Books.App,\n`
    after = "\n} {}"
    inTest = true
  } else if (!/^(pub |priv |@derive|layer |shareable |service |fn |test |const )/.test(first)) {
    if (!/^(\s*)provide \{/m.test(code)) {
      before = `provide { ${BASE}, hyper.store.Memory(1024), BooksInMemory, Books.App } {\n`
      after = "\n}"
    }
    inTest = true
  }
  // A block with one value, such as `hyper.openapi.Options { .. }`.
  if (inTest && !before.endsWith(",\n") && first.startsWith("hyper.")) before += "let _ = "
  const items = needed(before + code)
  const lets = items.filter((x) => x.let).map((x) => x.text)
  const top = items.filter((x) => !x.let).map((x) => x.text)
  if (inTest) {
    before = `test "block" {\n${lets.join("\n")}\n${before}`
    after += "\n}"
  }
  const head = `namespace shelf.block${i}\n\n${top.join("\n\n")}\n\n${before}`
  return { text: `${head}${code}${after}\n`, start: head.split("\n").length }
}

const pinned = /^ *toolchain: "(.+)"/m.exec(readFileSync(join(root, "workspace.blood"), "utf8"))[1]
for (const page of ["README.md", "docs/guide/install.md"]) {
  if (!readFileSync(join(root, page), "utf8").includes(` ${pinned} and Clang`)) fail(`${page}: the page does not name Blood ${pinned}, which workspace.blood pins`)
}

const isManifest = (b) => /^(Package|deps:)/.test(b.code[0])
const starter = (name) => readFileSync(join(root, "site/public/new", name), "utf8")
const block = (page, lang, start) => every.find((b) => b.page.endsWith(page) && b.lang === lang && b.code[0].startsWith(start)) ?? fail(`${page} has no block that starts with "${start}"`)
const manifest = block("/install.md", "rust", "Package {")
if (`${manifest.code.join("\n")}\n` !== starter("package.blood")) fail(`docs/guide/install.md:${manifest.line}: this is not site/public/new/package.blood, which the page fetches`)

// What the pages add to it: AWS-LC and the packages beside hyper (install.md), and traces (http-plugins.md).
const added = { deps: [], grants: [] }
for (const { code } of blocks.filter((b) => b.code[0] === "deps: [")) {
  const end = code.indexOf("]")
  added.deps.push(...code.slice(1, end))
  if (code[end + 1] === "grants: [") added.grants.push(...code.slice(end + 2, -1))
}

// The library as a Git repo, because Blood checks the access of a package that it fetches only.
rmSync(lib, { recursive: true, force: true })
mkdirSync(join(app, "blocks"), { recursive: true })
for (const x of ["pkg", "examples", "workspace.blood", "package.lock"]) cpSync(join(root, x), join(lib, x), { recursive: true })
const git = (...args) => execFileSync("git", ["-C", lib, "-c", "user.name=docs", "-c", "user.email=docs@localhost", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { stdio: "pipe" })
git("init", "-q", "-b", "master")
git("add", "-A")
git("commit", "-qm", "docs")
// The pages install the release of this version, so a page with another tag fails here.
git("tag", `v${/^ *version: "(.+)"/m.exec(readFileSync(join(root, "pkg/hyper/package.blood"), "utf8"))[1]}`)

const local = (text) => text.replaceAll("https://github.com/tunnckoCoreHQ/hyper-blood.git", `file://${lib}`)
writeFileSync(
  join(app, "package.blood"),
  local(
    manifest.code.join("\n")
      .replace("APP", "shelf")
      .replace("app.main", "shelf.main")
      // The text of the pages adds the line for C code (install.md), a log (http-plugins.md), and `regex` (api.md).
      .replace("    deps: [\n", () => `    ffi: Ffi {}\n    deps: [\n${added.deps.join("\n")}\n        Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }\n        Dep { name: "regex", source: .Blood }\n`)
      .replace("    grants: [\n", () => `    grants: [\n${added.grants.join("\n")}\n`),
  ),
)
cpSync(join(root, "examples/shelf/main.blood"), join(app, "main.blood"))
rmSync(join(app, "package.lock"), { force: true })

const files = new Map()
rmSync(join(app, "blocks"), { recursive: true, force: true })
mkdirSync(join(app, "blocks"))
for (const [i, block] of blocks.entries()) {
  // `run.sh blood` in examples/clients builds the client that the page describes.
  if (isManifest(block) || block.code[0].includes("books.Client")) continue
  const { text, start } = program(block, i)
  files.set(`blocks/b${i}.blood`, { block, start })
  writeFileSync(join(app, `blocks/b${i}.blood`), text)
}

// Each project has a store of its own, so the next run finds it.
const envOf = (store) => ({ ...process.env, BLOOD_PKG_ALLOW_LOCAL: "1", BLOOD_DB: join(out, store) })
const run = (cwd, store, command, ...args) => {
  const r = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 1 << 28, env: envOf(store) })
  if (r.error) fail(`${command}: ${r.error.message}`)
  return { ok: r.status === 0, text: r.stdout + r.stderr }
}
const blood = (...args) => run(app, "store", "blood", ...args)
if (process.env.KEEP) console.log(out)
const lock = blood("pkg", "lock")
if (!lock.ok) fail(`docs/guide/install.md:${manifest.line}: blood pkg lock refuses this package.blood\n${lock.text}`)
const check = blood("check", "--all-errors")
if (!check.ok) {
  fail(check.text.replace(/blocks\/b\d+\.blood(?::(\d+))?/g, (path, line) => {
    const { block, start } = files.get(path.replace(/:.*/, ""))
    const at = Number(line) - start
    return line && at >= 0 && at < block.code.length ? `${block.page}:${block.line + at}` : `${block.page}:${block.line} (tools/check-docs/names.blood)`
  }))
}
console.log(`checked ${files.size} blocks and the package.blood of the install page`)

// The commands for a new app, as the page has them. Only the addresses are others: the files of this
// checkout, a free port, and a folder with a dash, because the name is the choice of the user.
const commands = block("/install.md", "sh", "blood new ")
const shown = commands.code.join("\n")
if (block("README.md", "sh", "blood new ").code.join("\n") !== shown) fail("README.md: the commands for a new app are not the ones of docs/guide/install.md")
const port = await new Promise((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address()
    server.close(() => done(port))
  })
})
const fetched = join(out, "new")
mkdirSync(fetched, { recursive: true })
for (const name of ["main.blood", "package.blood"]) writeFileSync(join(fetched, name), local(starter(name)).replace("8080", port))
const started = join(out, "my-shelf")
rmSync(started, { recursive: true, force: true })
const steps = shown.replaceAll("shelf", "my-shelf").replace(/https:\/\/(nightly\.)?hyper-blood\.wgw\.lol\/new/g, `file://${fetched}`).split("\n")
const last = steps.pop()
if (last !== "blood run") fail(`docs/guide/install.md:${commands.line}: the last command is not "blood run"`)
const setup = run(out, "store-new", "bash", "-ec", `set -o pipefail\n${steps.join("\n")}`)
if (!setup.ok) fail(`docs/guide/install.md:${commands.line}: a command for a new app fails\n${setup.text}`)

const server = spawn("blood", ["run"], { cwd: started, env: envOf("store-new"), detached: true, stdio: ["ignore", "pipe", "pipe"] })
let log = ""
server.stdout.on("data", (x) => (log += x))
server.stderr.on("data", (x) => (log += x))
const ask = block("/install.md", "sh", "curl http://127.0.0.1:8080")
const answer = every[every.indexOf(ask) + 1].code.join("\n")
let got = ""
for (const end = Date.now() + 180_000; !got && server.exitCode === null && Date.now() < end; await sleep(200)) {
  const r = spawnSync("bash", ["-c", ask.code.join("\n").replace("8080", port)], { encoding: "utf8" })
  if (r.status === 0) got = r.stdout
}
if (server.exitCode === null) process.kill(-server.pid, "SIGTERM")
if (got !== answer) fail(`docs/guide/install.md:${ask.line}: the new app answers "${got}", and the page shows "${answer}"\n${log}`)

// The example of the README is for the same project.
const example = block("README.md", "rust", "/// A book on the shelf.")
writeFileSync(join(started, "main.blood"), `namespace app\n\n${example.code.join("\n")}\n`)
const readme = run(started, "store-new", "blood", "check")
if (!readme.ok) fail(`README.md:${example.line}: the example does not compile in the new app\n${readme.text}`)

// An app that exists: what Blood prints is what the page shows, and the lines work where the page says to paste them.
const add = block("/install.md", "sh", "blood pkg add ")
const printed = block("/install.md", "text", "pkg: ")
const old = join(out, "old")
rmSync(old, { recursive: true, force: true })
run(out, "store-old", "blood", "new", "old")
const words = add.code[0].replace(/github:tunnckoCoreHQ\/hyper-blood@(\S+)/, `file://${lib} --tag $1`).split(" ").slice(1)
const refused = run(old, "store-old", "blood", ...words).text
if (!refused.startsWith(`${local(printed.code.join("\n"))}\n`)) fail(`docs/guide/install.md:${printed.line}: blood pkg add prints something else\n${refused}`)
const lines = (key) => [...refused.matchAll(new RegExp(`^ +${key}: +(.+)$`, "gm"))].map((m) => m[1]).join("\n")
const before = readFileSync(join(old, "package.blood"), "utf8")
writeFileSync(join(old, "package.blood"), before.replace(/\}\s*$/, () => `    deps: [\n${lines("manifest")}\n]\n    grants: [\n${lines("grants")}\n]\n}\n`))
const pasted = run(old, "store-old", "blood", "pkg", "lock")
if (!pasted.ok) fail(`docs/guide/install.md:${add.line}: blood refuses the lines that it printed\n${pasted.text}`)
console.log("ran the commands of the install page for a new app and for an app that exists")

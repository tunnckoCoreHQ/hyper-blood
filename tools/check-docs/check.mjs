#!/usr/bin/env node
// Runs the install commands of the docs, and checks each Blood block in docs/guide and the README, in
// a project outside this repo.
//
//   node tools/check-docs/check.mjs     KEEP=1 prints the folder of the project
//
// The project is the one that the commands of docs/guide/install.md make, with this checkout in place
// of GitHub. So the check also fails when a new user would have to guess a command.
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
const app = join(out, "shelf")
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

const block = (page, lang, start) => every.find((b) => b.page.endsWith(page) && b.lang === lang && b.code[0].startsWith(start)) ?? fail(`${page} has no block that starts with "${start}"`)
const manifest = block("/install.md", "rust", "Package {")
const firstApp = block("/install.md", "rust", "namespace shelf")
const commands = block("/install.md", "sh", "blood new ")
if (block("README.md", "sh", "blood new ").code.join("\n") !== commands.code.join("\n")) fail("README.md: the install commands are not the ones of docs/guide/install.md")

// The project has a store of its own, so the next run finds it.
const env = { ...process.env, BLOOD_PKG_ALLOW_LOCAL: "1", BLOOD_DB: join(out, "store") }
const run = (cwd, command, ...args) => {
  const r = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 1 << 28, env })
  if (r.error) fail(`${command}: ${r.error.message}`)
  return { ok: r.status === 0, text: r.stdout + r.stderr }
}

// The library as a Git repo, because Blood checks the access of a package that it fetches only.
rmSync(lib, { recursive: true, force: true })
rmSync(app, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
for (const x of ["pkg", "examples", "workspace.blood", "package.lock"]) cpSync(join(root, x), join(lib, x), { recursive: true })
const git = (...args) => execFileSync("git", ["-C", lib, "-c", "user.name=docs", "-c", "user.email=docs@localhost", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { stdio: "pipe" })
git("init", "-q", "-b", "master")
git("add", "-A")
git("commit", "-qm", "docs")
// The pages install the release of this version, so a page with another tag fails here.
git("tag", `v${/^ *version: "(.+)"/m.exec(readFileSync(join(root, "pkg/hyper/package.blood"), "utf8"))[1]}`)

// The commands as the pages have them. Only the addresses are others: this checkout, and the noble-blood
// that it has. The page names the one of the last release, and the script auto-release.sh writes the next.
const noble = /noble-blood\.git", \w+: "(.+?)"/.exec(readFileSync(join(root, "pkg/hyper_noble/package.blood"), "utf8"))[1]
const local = (text) => text.replace(/github:tunnckoCoreHQ\/hyper-blood@(\S+)/g, `file://${lib} --tag $1`).replace(/noble-blood@\S+/g, `noble-blood@${noble}`)
const runBlock = (cwd, b) => {
  const r = run(cwd, "bash", "-ec", local(b.code.join("\n")))
  if (!r.ok) fail(`${b.page}:${b.line}: a command fails\n${r.text}`)
}
if (process.env.KEEP) console.log(out)
runBlock(out, commands)
const packageFile = join(app, "package.blood")
const plain = (text) => text.replaceAll(`file://${lib}`, "https://github.com/tunnckoCoreHQ/hyper-blood.git").replace(/[\s,]/g, "")
if (plain(readFileSync(packageFile, "utf8")) !== plain(manifest.code.join("\n"))) fail(`docs/guide/install.md:${manifest.line}: the commands write another package.blood\n${readFileSync(packageFile, "utf8")}`)

// The first app, until it answers on a free port.
const port = await new Promise((done) => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address()
    server.close(() => done(port))
  })
})
writeFileSync(join(app, "main.blood"), `${firstApp.code.join("\n").replace("8080", port)}\n`)
block("/install.md", "sh", "blood run")
const server = spawn("blood", ["run"], { cwd: app, env, detached: true, stdio: ["ignore", "pipe", "pipe"] })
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
if (got !== answer) fail(`docs/guide/install.md:${ask.line}: the first app answers "${got}", and the page shows "${answer}"\n${log}`)

// The example of the README is for the same project.
const example = block("README.md", "rust", "/// A book on the shelf.")
writeFileSync(join(app, "main.blood"), `namespace shelf\n\n${example.code.join("\n")}\n`)
const readme = run(app, "blood", "check")
if (!readme.ok) fail(`README.md:${example.line}: the example does not compile in the new app\n${readme.text}`)

// The packages beside hyper, in the order of the page. What a page adds inside a sentence, such as
// `blood pkg add regex`, is a command too.
const more = every.filter((b) => b.lang === "sh" && b.code[0].startsWith("blood pkg add "))
for (const b of more) runBlock(app, b)
for (const page of pages) {
  for (const [, command] of readFileSync(join(root, page), "utf8").matchAll(/`(blood pkg add [^`\n]+)`/g)) runBlock(app, { page, line: 1, code: [command] })
}
// The page adds this line for a `main` that provides the C library.
writeFileSync(packageFile, readFileSync(packageFile, "utf8").replace(/^ *entry: .*$/m, "$&\n    ffi: Ffi {}"))
cpSync(join(root, "examples/shelf/main.blood"), join(app, "main.blood"))

const files = new Map()
mkdirSync(join(app, "blocks"))
for (const [i, block] of blocks.entries()) {
  // `run.sh blood` in examples/clients builds the client that the page describes.
  if (block === manifest || block === firstApp || block.code[0].includes("books.Client")) continue
  const { text, start } = program(block, i)
  files.set(`blocks/b${i}.blood`, { block, start })
  writeFileSync(join(app, `blocks/b${i}.blood`), text)
}

const check = run(app, "blood", "check", "--all-errors")
if (!check.ok) {
  fail(check.text.replace(/blocks\/b\d+\.blood(?::(\d+))?/g, (path, line) => {
    const { block, start } = files.get(path.replace(/:.*/, ""))
    const at = Number(line) - start
    return line && at >= 0 && at < block.code.length ? `${block.page}:${block.line + at}` : `${block.page}:${block.line} (tools/check-docs/names.blood)`
  }))
}
console.log(`ran the install commands of ${more.length + 1} blocks and the first app, and checked ${files.size} blocks`)

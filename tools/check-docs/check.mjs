#!/usr/bin/env node
// Checks each Blood block in docs/guide and the README, in a project outside this repo.
//
//   node tools/check-docs/check.mjs     KEEP=1 prints the folder of the project
//
// The project is the one that docs/guide/install.md describes, with this checkout in place of
// GitHub. So the check also fails when a new user would have to guess a line of `package.blood`.
// A block is a part of a program: `names.blood` has the names that it does not write itself.

import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

const here = import.meta.dirname
const root = resolve(here, "../..")
// The folder stays, so the next run has the store of this one.
const out = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), `hyper-blood/docs-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`)
const app = join(out, "app")
const lib = join(out, "lib")

const guide = join(root, "docs/guide")
const pages = ["README.md", ...readdirSync(guide).filter((x) => x.endsWith(".md")).sort().map((x) => `docs/guide/${x}`)]
const blocks = pages.flatMap(blocksOf)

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
      // `::` is in no Blood code, so such a block is Rust.
      if (open.lang === "rust" && !open.code.some((x) => x.includes("::"))) found.push(open)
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

const BASE = "std.sys.Host, std.os.Libc, std.Log.Null, http.DnsLookup, http.ClientFetch(http.ClientFetchConfig {}), hyper.jose.Keys.Fixed(hyper.jose.KeySet.new())"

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
  // Only the entry of the package may provide the whole machine. Another function asks for it.
  const lines = code.replace(/^(pub fn main\(\)[^{]*?)( needs \{ std\.sys\.Host \})?( fails .*)?( \{)$([\s\S]*?^\})/m, (_, sig, _needs, fails = "", open, body) =>
    `${sig} needs { std.sys.Host, std.tasks.Tasks }${fails}${open}${body.replace("std.sys.Host }", "std.Log.Null }").replace(/std\.sys\.Host(, |$)/m, "")}`)
  const head = `namespace shelf.block${i}\n\n${top.join("\n\n")}\n\n${before}`
  return { text: `${head}${lines}${after}\n`, start: head.split("\n").length }
}

const pinned = /^ *toolchain: "(.+)"/m.exec(readFileSync(join(root, "workspace.blood"), "utf8"))[1]
for (const page of ["README.md", "docs/guide/install.md"]) {
  if (!readFileSync(join(root, page), "utf8").includes(` ${pinned} and Clang`)) fail(`${page}: the page does not name Blood ${pinned}, which workspace.blood pins`)
}

const isManifest = (b) => /^(Package|deps:)/.test(b.code[0])
const manifest = blocks.find((b) => b.page.endsWith("/install.md") && b.code[0] === "Package {")
const beside = blocks.find((b) => b.page.endsWith("/install.md") && b.code[0] === "deps: [")
const otel = blocks.find((b) => b.page.endsWith("/http-plugins.md") && b.code[0] === "deps: [")
if (!manifest || !beside || !otel) fail("install.md has no `Package` or no `deps`, or http-plugins.md has no `deps`")
const cut = beside.code.indexOf("grants: [")
const besideDeps = beside.code.slice(1, cut - 1).join("\n")
const besideGrants = beside.code.slice(cut + 1, -1).join("\n")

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
  local(manifest.code.join("\n"))
    // What the pages say to add: the packages beside hyper (install.md), traces and a log (http-plugins.md).
    .replace("    grants: [\n", () => `    grants: [\n${besideGrants}\n`)
    .replace("    deps: [\n", () => `    ffi: Ffi {}\n    deps: [\n${local(besideDeps)}\n${local(otel.code.slice(1, -1).join("\n"))}\n        Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }\n`),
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

const blood = (...args) => {
  const r = spawnSync("blood", args, { cwd: app, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, BLOOD_PKG_ALLOW_LOCAL: "1" } })
  if (r.error) fail(`blood: ${r.error.message}`)
  return { ok: r.status === 0, text: r.stdout + r.stderr }
}
if (process.env.KEEP) console.log(app)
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

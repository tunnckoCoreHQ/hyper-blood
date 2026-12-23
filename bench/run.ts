#!/usr/bin/env bun
// Runs the benchmark of Hyper against Hyper itself, `hyper-blood` and `pkg/http` alone.
//
//   nix develop -c bun bench/run.ts --hyper ~/repos/hyper
//
// Bun must be the version that Hyper wants, because it compiles Hyper. The load comes from the script
// of Hyper itself (`tools/bench-techempower.ts`), which is also its own load process. Nothing is
// written to the checkout of Hyper.

import { mkdir, readFile, writeFile } from "node:fs/promises"
import { cpus, release } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

const { values: flags } = parseArgs({
  options: {
    hyper: { type: "string", default: "" },
    rounds: { type: "string", default: "5" },
    seconds: { type: "string", default: "3" },
    // The defaults of Hyper on this number of CPUs.
    servers: { type: "string", default: String(Math.max(1, Math.floor(cpus().length * 0.6))) },
    loads: { type: "string", default: "" },
    conns: { type: "string", default: "256" },
    rows: { type: "string", default: "" },
    json: { type: "string", default: "" },
    "no-build": { type: "boolean", default: false },
  },
})

const root = resolve(import.meta.dir, "..")
const out = join(root, ".blood/bench")
const hyper = resolve(flags.hyper)
const loadScript = join(hyper, "tools/bench-techempower.ts")
const rounds = Number(flags.rounds)
const seconds = Number(flags.seconds)
const servers = Number(flags.servers)
const loads = Number(flags.loads || Math.max(1, cpus().length - servers))
const conns = Number(flags.conns)
const WARMUP_MS = 1000
/** The share of the CPUs that other programs may use when a measurement starts. */
const QUIET = 0.08

const POST_BODY = '{"name":"Ada","role":"admin"}'
const get = (path: string) => `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n`
const LOADS = [
  { name: "plaintext", pipeline: 16, request: get("/plaintext") },
  { name: "json", pipeline: 1, request: get("/json") },
  { name: "params", pipeline: 1, request: get("/users/42?name=ada") },
  {
    name: "post",
    pipeline: 1,
    request: `POST /users HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${POST_BODY.length}\r\nConnection: keep-alive\r\n\r\n${POST_BODY}`,
  },
] as const

interface Row {
  readonly id: string
  readonly name: string
  readonly command: (port: number) => string[]
}

const ROWS: readonly Row[] = [
  { id: "hyper", name: "Hyper", command: () => [join(out, "hyper-minimal")] },
  { id: "hyper-safe", name: "Hyper, safe headers", command: () => [join(out, "hyper-default")] },
  { id: "blood", name: "hyper-blood", command: (port) => [join(out, "servers"), "hyper", String(port)] },
  { id: "blood-safe", name: "hyper-blood, safe headers", command: (port) => [join(out, "servers"), "hyper-safe", String(port)] },
  { id: "run", name: "hyper-blood, hyper.run", command: (port) => [join(out, "servers"), "run", String(port)] },
  { id: "http", name: "pkg/http alone", command: (port) => [join(out, "servers"), "http", String(port)] },
]
const rows = flags.rows ? ROWS.filter((r) => flags.rows.split(",").includes(r.id)) : ROWS

interface Sample {
  readonly rps: number
  /** CPU time of the servers for one request, in microseconds. */
  readonly cpuUs: number
  /** How many CPUs the servers used. */
  readonly cores: number
}

async function run(command: string[], cwd = root): Promise<string> {
  const p = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe" })
  const [text, error] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  if ((await p.exited) !== 0) throw new Error(`${command.join(" ")}\n${text}\n${error}`)
  return text.trim()
}

/** The app of Hyper's benchmark, word for word. The second one keeps the default security. */
const hyperApp = (security: string) => `
import { app, route, MINIMAL_SECURITY } from ${JSON.stringify(join(hyper, "packages/core/src/index.ts"))}
const PORT = Number(process.env.PORT ?? 0)
const api = app({
  ${security}
  routes: [
    route.get("/plaintext").handle(() => "Hello, World!"),
    route.get("/json").handle(() => ({ message: "Hello, World!" })),
    route.get("/users/:id").handle(({ params, query }) => ({ id: params.id, name: (query as Record<string, string>).name })),
    route.post("/users").handle(({ body }) => {
      const b = body as { name?: string; role?: string }
      return { ok: true, name: b.name, role: b.role }
    }),
  ],
})
const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  routes: api.routes,
  fetch: api.fetch,
})
console.log("READY:" + server.port)
`

async function build(): Promise<void> {
  await mkdir(out, { recursive: true })
  if (rows.some((r) => r.id.startsWith("hyper"))) {
    for (const [name, security] of [["minimal", "security: MINIMAL_SECURITY,"], ["default", ""]] as const) {
      const source = join(out, `hyper-${name}.ts`)
      await writeFile(source, hyperApp(security))
      await run([process.execPath, "compile", "--production", "--trim", `--tsconfig-override=${join(hyper, "tsconfig.base.json")}`, `--outfile=${join(out, `hyper-${name}`)}`, source], out)
    }
  }
  await run(["blood", "build", "bench.main", "--release", "-o", join(out, "servers")])
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() })
  const port = probe.port
  probe.stop(true)
  if (port === undefined) throw new Error("no free port")
  return port
}

async function start(row: Row): Promise<{ port: number; process: Bun.Subprocess }> {
  const port = freePort()
  const process_ = Bun.spawn(row.command(port), {
    cwd: out,
    env: { ...process.env, NODE_ENV: "production", PORT: String(port) },
    stdout: "ignore",
    stderr: "inherit",
  })
  for (let i = 0; i < 100; i++) {
    const ready = await fetch(`http://127.0.0.1:${port}/plaintext`).then((r) => r.ok, () => false)
    if (ready) return { port, process: process_ }
    await Bun.sleep(50)
  }
  process_.kill()
  throw new Error(`${row.name} does not answer`)
}

/** Fails when an answer is not what the benchmark expects, so no row wins with a wrong one. */
async function verify(row: Row, port: number): Promise<void> {
  const post = { method: "POST", headers: { "content-type": "application/json" }, body: POST_BODY }
  const wanted: [string, string, RequestInit?][] = [
    ["/plaintext", "Hello, World!"],
    ["/json", '{"message":"Hello, World!"}'],
    ["/users/42?name=ada", '{"id":"42","name":"ada"}'],
    ["/users", '{"ok":true,"name":"Ada","role":"admin"}', post],
  ]
  for (const [path, body, init] of wanted) {
    const answer = await fetch(`http://127.0.0.1:${port}${path}`, init)
    const text = await answer.text()
    const safe = answer.headers.get("x-frame-options") !== null
    if (answer.status !== 200 || text !== body || safe !== row.id.endsWith("-safe")) {
      throw new Error(`${row.name} ${path}: ${answer.status} ${text}, safe headers: ${safe}`)
    }
  }
}

/** The CPU seconds that a process used, from fields 14 and 15 of `/proc/<pid>/stat`. */
async function cpuSeconds(pid: number): Promise<number> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8")
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ")
  return (Number(fields[11]) + Number(fields[12])) / 100
}

async function rssMb(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, "utf8")
  return Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) / 1024
}

/** The share of all CPUs in use during one second. */
async function busy(): Promise<number> {
  const read = async () => {
    const first = (await readFile("/proc/stat", "utf8")).split("\n")[0] ?? ""
    const n = first.trim().split(/\s+/).slice(1, 9).map(Number)
    const total = n.reduce((a, b) => a + b, 0)
    return { total, idle: (n[3] ?? 0) + (n[4] ?? 0) }
  }
  const a = await read()
  await Bun.sleep(1000)
  const b = await read()
  return 1 - (b.idle - a.idle) / (b.total - a.total)
}

/** Waits until nobody else uses the machine, and returns how busy it still is. */
async function quiet(): Promise<number> {
  for (let i = 0; ; i++) {
    const now = await busy()
    if (now < QUIET) return now
    if (i % 15 === 0) console.error(`waiting: other programs use ${Math.round(now * 100)}% of the CPUs`)
    await Bun.sleep(1000)
  }
}

async function measure(ports: number[], pids: number[], load: (typeof LOADS)[number]): Promise<Sample> {
  const workers = Array.from({ length: loads }, () =>
    Bun.spawn([process.execPath, "run", loadScript], {
      cwd: out,
      env: {
        ...process.env,
        TFB_LOAD_WORKER: "1",
        TFB_PORTS: ports.join(","),
        TFB_RAW_REQ: load.request,
        TFB_CONNS: String(Math.max(1, Math.floor(conns / loads))),
        TFB_PIPELINE: String(load.pipeline),
        TFB_DURATION_MS: String(seconds * 1000),
        TFB_WARMUP_MS: String(WARMUP_MS),
      },
      stdout: "pipe",
      stderr: "inherit",
    }),
  )
  const used = async () => (await Promise.all(pids.map(cpuSeconds))).reduce((a, b) => a + b, 0)
  await Bun.sleep(WARMUP_MS + 600)
  const [cpu0, t0] = [await used(), performance.now()]
  await Bun.sleep(seconds * 1000 - 900)
  const cores = ((await used()) - cpu0) / ((performance.now() - t0) / 1000)

  let rps = 0
  for (const w of workers) {
    const { completed, elapsedSec }: { completed: number; elapsedSec: number } = JSON.parse(await new Response(w.stdout).text())
    rps += completed / elapsedSec
  }
  return { rps, cores, cpuUs: (cores / rps) * 1e6 }
}

const median = (list: number[]): number => {
  const sorted = [...list].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

if (!flags.hyper) throw new Error("--hyper <folder> is the checkout of Hyper")
if (!flags["no-build"]) await build()

const samples = new Map(rows.map((r) => [r.id, { loads: new Map(LOADS.map((l) => [l.name, [] as Sample[]])), rss: [] as number[] }]))
const noise: number[] = []
for (let round = 0; round < rounds; round++) {
  // The order turns around in each round, so a machine that gets slower hits every row.
  for (const row of round % 2 ? [...rows].reverse() : rows) {
    const pool = await Promise.all(Array.from({ length: servers }, () => start(row)))
    const kept = samples.get(row.id)
    if (!kept) continue
    try {
      const [ports, pids] = [pool.map((s) => s.port), pool.map((s) => s.process.pid)]
      await verify(row, ports[0] ?? 0)
      for (const load of LOADS) {
        noise.push(await quiet())
        kept.loads.get(load.name)?.push(await measure(ports, pids, load))
      }
      kept.rss.push((await Promise.all(pids.map(rssMb))).reduce((a, b) => a + b, 0))
    } finally {
      for (const s of pool) s.process.kill()
      await Promise.all(pool.map((s) => s.process.exited))
    }
  }
  console.error(`round ${round + 1} of ${rounds}`)
}

const k = (n: number) => `${(n / 1000).toFixed(1)}k`
console.log(`${cpus()[0]?.model}, ${cpus().length} CPUs, Linux ${release()}`)
console.log(`Hyper ${await run(["git", "rev-parse", "--short", "HEAD"], hyper)} on Bun ${Bun.version}, ${await run(["blood", "--version"])}, hyper-blood ${await run(["git", "rev-parse", "--short", "HEAD"])}`)
console.log(`${servers} servers, ${loads} load processes, ${conns} connections, ${rounds} rounds of ${seconds} s, other programs used at most ${Math.round(Math.max(...noise) * 100)}% of the CPUs\n`)
for (const load of LOADS) {
  console.log(`${load.name}, pipeline ${load.pipeline}\n\n| Server | Requests per second | Lowest to highest | Server CPU per request | CPUs used |\n| --- | ---: | ---: | ---: | ---: |`)
  for (const row of rows) {
    const s = samples.get(row.id)?.loads.get(load.name) ?? []
    const rps = s.map((x) => x.rps)
    console.log(`| ${row.name} | ${k(median(rps))} | ${k(Math.min(...rps))} to ${k(Math.max(...rps))} | ${median(s.map((x) => x.cpuUs)).toFixed(2)} µs | ${median(s.map((x) => x.cores)).toFixed(1)} |`)
  }
  console.log()
}
console.log("memory of all servers after the load\n\n| Server | RSS |\n| --- | ---: |")
for (const row of rows) console.log(`| ${row.name} | ${median(samples.get(row.id)?.rss ?? []).toFixed(1)} MB |`)

console.log("\none request in memory, without a socket\n\n| Server | Route | Time | Heap allocations |\n| --- | --- | ---: | ---: |")
await quiet()
console.log(await run([join(out, "servers"), "in-memory"]))

if (flags.json) {
  const result = rows.map((r) => ({ id: r.id, rss: samples.get(r.id)?.rss, loads: Object.fromEntries(samples.get(r.id)?.loads ?? []) }))
  await writeFile(flags.json, JSON.stringify({ servers, loads, conns, rounds, seconds, noise, result }, null, 2))
}

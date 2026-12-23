#!/usr/bin/env bun
// Runs the benchmark of Hyper against Hyper itself, `hyper-blood` and `pkg/http` alone.
//
//   nix develop -c bun bench/run.ts --hyper ~/repos/hyper
//
// Bun must be the version that Hyper wants, because it compiles Hyper. The load comes from the script
// of Hyper itself (`tools/bench-techempower.ts`), which is also its own load process, and the latency
// comes from `bench/latency.ts`. Nothing is written to the checkout of Hyper.
//
// A measurement during which other programs used the CPUs is thrown away and repeated.

import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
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
/** The share of all CPUs that other programs may use right before a measurement, and while it runs. */
const QUIET = 0.05
/** Requests per second on each server while the latency is measured. All rows can take it. */
const RATE = 6000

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

const blood = (binary: string, mode: string) => (port: number) => [join(out, binary), mode, String(port)]
const ROWS: readonly Row[] = [
  { id: "hyper", name: "Hyper on Bun", command: () => [join(out, "hyper-minimal")] },
  { id: "serve", name: "`hyper.serve`", command: blood("bench_hyper", "serve") },
  { id: "run", name: "`hyper.run`", command: blood("bench_hyper", "run") },
  { id: "run-quick", name: "`hyper.run`, `quick`", command: blood("bench_hyper", "run-quick") },
  { id: "http", name: "`pkg/http` alone", command: blood("bench_http", "serve") },
  { id: "hyper-safe", name: "Hyper on Bun, safe headers", command: () => [join(out, "hyper-default")] },
  { id: "serve-safe", name: "`hyper.serve`, safe headers", command: blood("bench_hyper", "serve-safe") },
]
const rows = flags.rows ? ROWS.filter((r) => flags.rows.split(",").includes(r.id)) : ROWS

interface Sample {
  readonly rps: number
  /** CPU time of the servers for one request, in microseconds. */
  readonly cpuUs: number
}

interface Latency {
  readonly p50: number
  readonly p99: number
}

/** What other programs used, as a share of all CPUs. */
interface Noise {
  readonly before: number
  readonly during: number
}

interface Round {
  readonly loads: Record<string, Sample>
  readonly latency: Latency
  readonly rssMb: number
  readonly noise: Noise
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
  if (rows.some((x) => x.id.startsWith("hyper"))) {
    for (const [name, security] of [["minimal", "security: MINIMAL_SECURITY,"], ["default", ""]] as const) {
      const source = join(out, `hyper-${name}.ts`)
      await writeFile(source, hyperApp(security))
      await run([process.execPath, "compile", "--production", "--trim", `--tsconfig-override=${join(hyper, "tsconfig.base.json")}`, `--outfile=${join(out, `hyper-${name}`)}`, source], out)
    }
  }
  for (const name of ["bench_hyper", "bench_http"]) await run(["blood", "build", `${name}.main`, "--release", "-o", join(out, name)])
}

/** Below the ports that the system gives to outgoing connections, and never the same one twice. */
let nextPort = 20_000

async function start(row: Row): Promise<{ port: number; process: Bun.Subprocess }> {
  for (let tries = 0; tries < 5; tries++) {
    const port = nextPort++
    const child = Bun.spawn(row.command(port), {
      cwd: out,
      env: { ...process.env, NODE_ENV: "production", PORT: String(port) },
      stdout: "ignore",
      stderr: "inherit",
    })
    // A server that ends at once found its port taken by another program.
    for (let i = 0; i < 100 && child.exitCode === null; i++) {
      await Bun.sleep(50)
      const ready = await fetch(`http://127.0.0.1:${port}/plaintext`).then((r) => r.ok, () => false)
      if (ready && child.exitCode === null) return { port, process: child }
    }
    child.kill()
  }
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

/** The CPU seconds of every process but `ours`, with the children that already ended. */
async function othersCpu(ours: ReadonlySet<number>): Promise<number> {
  const pids = (await readdir("/proc")).map(Number).filter((pid) => pid > 0 && !ours.has(pid))
  const each = await Promise.all(
    pids.map(async (pid) => {
      // A process can end between the two steps.
      const text = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => "")
      const fields = text.slice(text.lastIndexOf(")") + 2).split(" ")
      return fields.slice(11, 15).reduce((a, b) => a + Number(b), 0) / 100
    }),
  )
  return each.reduce((a, b) => a + b, 0)
}

/** Runs `work`, and returns its result and the share of all CPUs that other programs used meanwhile. */
async function watched<T>(servers: readonly number[], work: () => Promise<T>): Promise<{ result: T; share: number }> {
  // The load processes start and end inside `work`, so neither count sees them.
  const ours = new Set([process.pid, ...servers])
  const [before, t0] = [await othersCpu(ours), performance.now()]
  const result = await work()
  const used = Math.max(0, (await othersCpu(ours)) - before)
  return { result, share: used / ((performance.now() - t0) / 1000) / cpus().length }
}

let repeated = 0

/** Runs `work` on a quiet machine, and again when the machine did not stay quiet. */
async function quietly<T>(servers: readonly number[], work: () => Promise<T>): Promise<{ result: T; noise: Noise }> {
  for (let tries = 0; ; tries++) {
    const { share: before } = await watched(servers, () => Bun.sleep(1000))
    if (before > QUIET) {
      if (tries % 15 === 0) console.error(`waiting: other programs use ${Math.round(before * 100)}% of the CPUs`)
      continue
    }
    const { result, share: during } = await watched(servers, work)
    if (during <= QUIET) return { result, noise: { before, during } }
    repeated++
    console.error(`repeated: other programs used ${Math.round(during * 100)}% of the CPUs meanwhile`)
  }
}


async function latency(ports: number[]): Promise<Latency> {
  const each = Math.max(1, Math.floor(conns / loads))
  const workers = Array.from({ length: loads }, () =>
    Bun.spawn([process.execPath, "run", join(import.meta.dir, "latency.ts")], {
      cwd: out,
      env: {
        ...process.env,
        LAT_PORTS: ports.join(","),
        LAT_REQUEST: get("/json"),
        LAT_CONNS: String(each),
        LAT_INTERVAL_MS: String((each * loads * 1000) / (RATE * servers)),
        LAT_WARMUP_MS: String(WARMUP_MS),
        LAT_DURATION_MS: String(seconds * 1000),
      },
      stdout: "pipe",
      stderr: "inherit",
    }),
  )
  const counts = new Map<number, number>()
  for (const w of workers) {
    const buckets: [number, number][] = JSON.parse(await new Response(w.stdout).text())
    for (const [us, n] of buckets) counts.set(us, (counts.get(us) ?? 0) + n)
    await w.exited
  }

  const sorted = [...counts].sort((a, b) => a[0] - b[0])
  const total = sorted.reduce((a, [, n]) => a + n, 0)
  if (total < RATE * servers * seconds * 0.98) throw new Error(`only ${total} answers at a fixed rate`)
  const at = (share: number) => {
    let seen = 0
    for (const [us, n] of sorted) {
      seen += n
      if (seen >= total * share) return us
    }
    return 0
  }
  return { p50: at(0.5), p99: at(0.99) }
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
    await w.exited
  }
  return { rps, cpuUs: (cores / rps) * 1e6 }
}

const median = (list: number[]): number => {
  const sorted = [...list].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

if (!flags.hyper) throw new Error("--hyper <folder> is the checkout of Hyper")
if (!flags["no-build"]) await build()

async function runRow(row: Row): Promise<Round> {
  const pool = await Promise.all(Array.from({ length: servers }, () => start(row)))
  const [ports, pids] = [pool.map((s) => s.port), pool.map((s) => s.process.pid)]
  try {
    await verify(row, ports[0] ?? 0)
    const noise: Noise[] = []
    const taken: Record<string, Sample> = {}
    for (const load of LOADS) {
      const { result, noise: n } = await quietly(pids, () => measure(ports, pids, load))
      taken[load.name] = result
      noise.push(n)
    }
    const { result, noise: n } = await quietly(pids, () => latency(ports))
    noise.push(n)
    const rss = await Promise.all(pids.map(rssMb))
    return {
      loads: taken,
      latency: result,
      rssMb: rss.reduce((a, b) => a + b, 0),
      noise: { before: Math.max(...noise.map((x) => x.before)), during: Math.max(...noise.map((x) => x.during)) },
    }
  } finally {
    for (const s of pool) s.process.kill()
    await Promise.all(pool.map((s) => s.process.exited))
  }
}

const results = new Map<string, Round[]>(rows.map((r) => [r.id, []]))
for (let round = 0; round < rounds; round++) {
  // The order turns around in each round, so a machine that gets slower hits every row.
  for (const row of round % 2 ? [...rows].reverse() : rows) results.get(row.id)?.push(await runRow(row))
  if (flags.json) await writeFile(flags.json, JSON.stringify({ servers, loads, conns, rounds, seconds, repeated, results: Object.fromEntries(results) }, null, 2))
  console.error(`round ${round + 1} of ${rounds}`)
}

const k = (n: number) => `${n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : Math.round(n / 1000) + "k"}`
const ms = (us: number) => `${(us / 1000).toFixed(2)} ms`
const cell = (list: number[], show: (n: number) => string) => `**${show(median(list))}**<br />${show(Math.min(...list))} to ${show(Math.max(...list))}`
const rps = (r: Round, load: string) => r.loads[load]?.rps ?? 0
const percent = (share: number) => `${(share * 100).toFixed(1)}%`

console.log(`${cpus()[0]?.model}, ${cpus().length} CPUs, Linux ${release()}`)
console.log(`Hyper ${await run(["git", "rev-parse", "--short", "HEAD"], hyper)} on Bun ${Bun.version}, ${await run(["blood", "--version"])}, hyper-blood ${await run(["git", "rev-parse", "--short", "HEAD"])}`)
console.log(`${servers} servers, ${loads} load processes, ${Math.floor(conns / loads) * loads} connections, ${rounds} rounds of ${seconds} s, latency at ${RATE * servers} requests per second, ${repeated} measurements repeated\n`)

console.log("| Server | Plaintext, 16 at once | JSON | JSON POST | Real world | p50 | p99 | Memory | Binary |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
for (const row of rows) {
  const all = results.get(row.id) ?? []
  const size = (await stat(row.command(0)[0] ?? "")).size
  console.log(`| ${[
    row.name,
    cell(all.map((r) => rps(r, "plaintext")), k),
    cell(all.map((r) => rps(r, "json")), k),
    cell(all.map((r) => rps(r, "post")), k),
    // As Hyper counts it: the mean of a path with a query, and of a JSON POST.
    cell(all.map((r) => (rps(r, "params") + rps(r, "post")) / 2), k),
    cell(all.map((r) => r.latency.p50), ms),
    cell(all.map((r) => r.latency.p99), ms),
    `${Math.round(median(all.map((r) => r.rssMb)))} MB`,
    `${(size / 1e6).toFixed(1)} MB`,
  ].join(" | ")} |`)
}

console.log("\nserver CPU time for one request\n\n| Server | Plaintext, 16 at once | JSON | Params | JSON POST |\n| --- | ---: | ---: | ---: | ---: |")
for (const row of rows) {
  const cpu = LOADS.map((l) => `${median((results.get(row.id) ?? []).map((r) => r.loads[l.name]?.cpuUs ?? 0)).toFixed(1)} µs`)
  console.log(`| ${row.name} | ${cpu.join(" | ")} |`)
}

console.log(`\nwhat other programs used of the CPUs, right before a measurement and during it, the highest of each round\n\n| Server | ${Array.from({ length: rounds }, (_, i) => `Round ${i + 1}`).join(" | ")} |\n| --- |${" ---: |".repeat(rounds)}`)
for (const row of rows) console.log(`| ${row.name} | ${(results.get(row.id) ?? []).map((r) => `${percent(r.noise.before)}, ${percent(r.noise.during)}`).join(" | ")} |`)

console.log("\none request in memory, without a socket\n\n| Server | Route | Time | Heap allocations |\n| --- | --- | ---: | ---: |")
for (const binary of ["bench_http", "bench_hyper"]) console.log((await quietly([], () => run([join(out, binary), "in-memory"]))).result)

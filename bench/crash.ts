#!/usr/bin/env bun
// Counts what a trap costs: a server under a fixed load gets a request that traps once a second.
//
//   nix develop -c bun bench/crash.ts
//
// The load does not wait for the server: 1,000 requests a second on 50 connections that stay open, and
// 500 a second that each open a connection. Each operation takes 2 ms, which keeps the 8 workers of one
// child about 40% busy: more would measure the wait for a worker and not the trap.

import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

const { values: flags } = parseArgs({
  options: {
    seconds: { type: "string", default: "10" },
    modes: { type: "string", default: "none,1,2,4" },
    port: { type: "string", default: "19100" },
    "no-build": { type: "boolean", default: false },
  },
})

const root = resolve(import.meta.dir, "..")
const binary = join(root, "target/bench/bench_crash")
const seconds = Number(flags.seconds)
const KEPT = 50
const KEPT_RATE = 1000
const NEW_RATE = 500

type End = "answered" | "unanswered" | "refused"

/** One connection. `ask` sends a request and says how it ended. */
class Line {
  private socket: Bun.Socket | undefined
  private settle: ((end: End) => void) | undefined

  constructor(private readonly port: number) {}

  private finish(end: End) {
    const settle = this.settle
    this.settle = undefined
    settle?.(end)
  }

  async ask(path: string): Promise<End> {
    try {
      this.socket ??= await Bun.connect({
        hostname: "127.0.0.1",
        port: this.port,
        socket: {
          data: (_, bytes) => this.finish(bytes.toString("latin1").startsWith("HTTP/1.1 200") ? "answered" : "unanswered"),
          close: () => { this.socket = undefined; this.finish("unanswered") },
          error: () => { this.socket = undefined; this.finish("unanswered") },
        },
      })
    } catch {
      return "refused"
    }
    return new Promise((done) => {
      this.settle = done
      const timer = setTimeout(() => this.finish("unanswered"), 5000)
      const settled = this.settle
      this.settle = (end) => { clearTimeout(timer); settled(end) }
      this.socket?.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\n\r\n`)
    })
  }

  close() { this.socket?.end() }
}

async function once(port: number, path: string): Promise<End> {
  const line = new Line(port)
  const end = await line.ask(path)
  line.close()
  return end
}

async function until(port: number): Promise<number> {
  const start = performance.now()
  while (performance.now() - start < 2000) {
    if ((await once(port, "/ok")) === "answered") return performance.now() - start
    await Bun.sleep(1)
  }
  return Infinity
}

const median = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0

async function measure(mode: string, port: number) {
  const command = mode === "none" ? ["run", `${port}`] : ["supervise", `${port}`, mode]
  const server = Bun.spawn([binary, ...command], { stdout: "ignore", stderr: "ignore" })
  await until(port)
  await Bun.sleep(1000)

  const kept: Record<End, number> = { answered: 0, unanswered: 0, refused: 0 }
  const fresh: Record<End, number> = { answered: 0, unanswered: 0, refused: 0 }
  const back: number[] = []
  const work: Promise<unknown>[] = []
  const start = performance.now()
  const stop = start + seconds * 1000

  for (let i = 0; i < KEPT; i++) {
    work.push((async () => {
      const line = new Line(port)
      const gap = (1000 * KEPT) / KEPT_RATE
      for (let due = start + (gap * i) / KEPT; due < stop; due += gap) {
        await Bun.sleep(Math.max(0, due - performance.now()))
        kept[await line.ask("/slow?ms=2")]++
      }
      line.close()
    })())
  }
  work.push((async () => {
    const open: Promise<void>[] = []
    for (let i = 0; i < NEW_RATE * seconds; i++) {
      await Bun.sleep(Math.max(0, start + (1000 * i) / NEW_RATE - performance.now()))
      open.push(once(port, "/slow?ms=2").then((end) => { fresh[end]++ }))
    }
    await Promise.all(open)
  })())
  work.push((async () => {
    for (let due = start + 500; due < stop; due += 1000) {
      await Bun.sleep(Math.max(0, due - performance.now()))
      await once(port, "/trap/index?at=9")
      back.push(await until(port))
    }
  })())
  await Promise.all(work)
  server.kill()
  await server.exited

  const lost = kept.unanswered + kept.refused + fresh.unanswered + fresh.refused
  const total = lost + kept.answered + fresh.answered
  return {
    supervisor: mode === "none" ? "none" : mode === "1" ? "1 child" : `${mode} children`,
    requests: total,
    lost,
    "lost %": Number(((100 * lost) / total).toFixed(2)),
    traps: back.length,
    "kept: cut off": kept.unanswered,
    "kept: refused": kept.refused,
    "new: cut off": fresh.unanswered,
    "new: refused": fresh.refused,
    "serves again, median ms": Number(median(back).toFixed(1)),
    "max ms": Number(Math.max(...back).toFixed(1)),
  }
}

if (!flags["no-build"]) {
  const build = Bun.spawn(["blood", "build", "bench_crash.main", "--release", "-o", binary], { cwd: root, stdout: "ignore", stderr: "inherit" })
  if ((await build.exited) !== 0) process.exit(1)
}
const rows = []
let port = Number(flags.port)
for (const mode of flags.modes.split(",")) rows.push(await measure(mode, port++))
console.table(rows)

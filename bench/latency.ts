// One load process with a fixed rate, for `bench/run.ts`. The load of Hyper sends as fast as it can and
// does not time a request. A latency under that load only says how long the queue is.
//
// Each connection sends one request each `interval`. When the answer to the last one is not there yet,
// the next request waits, and its time counts from the moment when it was due.

const env = (name: string) => process.env[name] ?? ""
const ports = env("LAT_PORTS").split(",").map(Number)
const request = env("LAT_REQUEST")
const conns = Number(env("LAT_CONNS"))
const interval = Number(env("LAT_INTERVAL_MS"))
const warmup = Number(env("LAT_WARMUP_MS"))
const duration = Number(env("LAT_DURATION_MS"))

interface Conn {
  socket: Bun.Socket<Conn>
  /** When the next request is due. */
  due: number
  /** When the open request started, or 0 without one. */
  started: number
  received: number
  /** The length of an answer, from the first one. */
  size: number
  waiting: number[]
}

const buckets = new Map<number, number>()
const begin = performance.now() + 100
const measureFrom = begin + warmup
const end = measureFrom + duration

function send(c: Conn, started: number): void {
  c.started = started
  c.received = 0
  c.socket.write(request)
}

function sizeOf(chunk: Buffer): number {
  const text = chunk.toString("latin1")
  const head = text.indexOf("\r\n\r\n")
  const length = /content-length: *(\d+)/i.exec(text)?.[1]
  if (!text.startsWith("HTTP/1.1 200") || head < 0 || length === undefined) throw new Error(`unexpected answer: ${text}`)
  return head + 4 + Number(length)
}

const open = Array.from({ length: conns }, (_, i) =>
  Bun.connect<Conn>({
    hostname: "127.0.0.1",
    port: ports[i % ports.length] ?? 0,
    data: undefined as never,
    socket: {
      data({ data: c }, chunk) {
        if (c.size === 0) c.size = sizeOf(chunk)
        c.received += chunk.byteLength
        if (c.received < c.size) return
        const now = performance.now()
        if (c.started >= measureFrom && c.started < end) {
          const us = Math.round((now - c.started) * 1000)
          buckets.set(us, (buckets.get(us) ?? 0) + 1)
        }
        c.started = 0
        const next = c.waiting.shift()
        if (next !== undefined) send(c, next)
      },
      error(_, error) {
        throw error
      },
    },
  }).then((socket) => {
    const c: Conn = { socket, due: begin + (interval * i) / conns, started: 0, received: 0, size: 0, waiting: [] }
    socket.data = c
    return c
  }),
)
const all = await Promise.all(open)

const timer = setInterval(() => {
  const now = performance.now()
  if (now >= end) {
    clearInterval(timer)
    // The last answers get a moment to arrive.
    setTimeout(() => {
      console.log(JSON.stringify([...buckets]))
      process.exit(0)
    }, 300)
    return
  }
  for (const c of all) {
    if (c.due > now) continue
    if (c.started === 0) send(c, now)
    else c.waiting.push(c.due)
    c.due += interval
  }
}, 1)

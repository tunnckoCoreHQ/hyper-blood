// Starts the program of `main.blood` with a new key for each algorithm, and searches its memory each time that it
// stops. It prints the name and the place of a leak, never a value. The page lat.md/jose.md says how it works.
import { spawn } from "node:child_process"
import { createHash, createHmac, generateKeyPairSync, randomBytes } from "node:crypto"
import { closeSync, openSync, readFileSync, readSync } from "node:fs"

const JWK_LEN = 8192

const hash = (name, ...parts) => parts.reduce((h, part) => h.update(part), createHash(name)).digest()
const hmac = (key, ...parts) => parts.reduce((h, part) => h.update(part), createHmac("sha256", key)).digest()
const decode = (text) => Buffer.from(text, "base64url")
const reversed = (bytes) => Buffer.from(bytes).reverse()

const number = (bytes) => BigInt(`0x${bytes.toString("hex")}`)
const bytes = (x, len) => Buffer.from(x.toString(16).padStart(2 * len, "0"), "hex")
const mod = (x, m) => ((x % m) + m) % m
const power = (base, exponent, m) => {
  let out = 1n
  for (let b = mod(base, m), e = exponent; e > 0n; e >>= 1n, b = (b * b) % m) if (e & 1n) out = (out * b) % m
  return out
}

// The values that give a key away. `held` are the ones that a signer keeps, with the number of their copies, and
// `signed` makes the ones between the steps of a signature.

// A signer holds the numbers of its PKCS#8, each without zeros in front. The values between the steps have the names of
// `rsa_crt_sign` in `pkg/hyper/unaudited/taken.blood`. AWS-LC blinds with a random number that nobody knows, so for it only
// the ones without `r` say something, in its Montgomery form too, which is one word shorter.
function rsa(jwk) {
  const [n, e, d, p, q, dp, dq, qi] = ["n", "e", "d", "p", "q", "dp", "dq", "qi"].map((name) => number(decode(jwk[name])))
  const len = 256, half = 136, r2 = 1n << BigInt(2 * 8 * half), limb = 1n << 64n
  const inverse = (m) => {
    let x = 1n
    for (let i = 0; i < 6; i++) x = mod(x * (2n - m * x), limb)
    return mod(-x, limb)
  }
  const held = Object.fromEntries(Object.entries({ d, p, q, dp, dq, qi }).map(([name, x]) => [name, bytes(x, Math.ceil(x.toString(16).length / 2))]))
  const made = { rrp: bytes(r2 % p, half), rrq: bytes(r2 % q, half) }
  const short = (x, m) => bytes((x << 1024n) % m, 128)
  const packed = Buffer.concat([bytes(BigInt(len), 2), bytes(n, len), bytes(e, 8), ...[d, p, q, dp, dq, qi].map((x) => bytes(x, len)), ...Object.values(made), bytes(inverse(p), 8), bytes(inverse(q), 8)])
  const signed = (input, signature) => {
    const digest = hash("sha256", input)
    const em = bytes(power(number(signature), e, n), len)
    const seed = hash("sha256", "hyper.jose rsa blind seed", packed, digest)
    const prk = hmac(seed, hash("sha256", packed, em))
    const expand = (label, size) => {
      let last = Buffer.alloc(0), out = last
      for (let i = 1; out.length < size; i++) out = Buffer.concat([out, (last = hmac(prk, last, label, Buffer.from([i])))])
      return number(out.subarray(0, size))
    }
    const r = expand("rsa blind r n\0", len + 16) % n
    const blind = (number(em) * power(r, e, n)) % n
    const [m1, m2] = [power(blind, dp, p), power(blind, dq, q)]
    const s = power(number(em), d, n)
    return {
      ...made, "1 / q in Montgomery form": short(qi, p), "s mod p in Montgomery form": short(s % p, p), "s mod q in Montgomery form": short(s % q, q),
      seed, prk, r: bytes(r, len), r_p: bytes(r % p, half), r_q: bytes(r % q, half),
      m_blind: bytes(blind, len), cp: bytes(blind % p, half), cq: bytes(blind % q, half),
      m1: bytes(m1, half), m2: bytes(m2, half), s_blind: bytes((s * r) % n, len),
      "s mod p": bytes(s % p, half), "s mod q": bytes(s % q, half),
      "blinded dp": bytes(dp + expand("rsa blind b dp", 8) * (p - 1n), half), "blinded dq": bytes(dq + expand("rsa blind b dq", 8) * (q - 1n), half),
    }
  }
  return { held, copies: 1, signed }
}

const ecdsa = (order) => (jwk) => {
  const d = number(decode(jwk.d))
  const both = (name, x) => ({ [name]: bytes(x, 32), [`${name} in Montgomery form`]: bytes((x << 256n) % order, 32) })
  const signed = (input, signature) => {
    const [r, s] = [number(signature.subarray(0, 32)), number(signature.subarray(32))]
    const sum = (number(hash("sha256", input)) + r * d) % order
    const inverse = (s * power(sum, order - 2n, order)) % order
    const nonce = power(inverse, order - 2n, order)
    // Over secp256k1, a signature gives the nonce or its negative.
    return { ...both("nonce", nonce), ...both("negated nonce", order - nonce), ...both("inverse of the nonce", inverse), ...both("r * d", (r * d) % order), ...both("e + r * d", sum) }
  }
  return { held: { d: bytes(d, 32) }, copies: 1, signed }
}

// The seed gives `rho'`, which makes the secret polynomials, and `K`, which goes into the nonce (FIPS 204, algorithm 6).
const mlDsa = (k, l) => (jwk) => {
  const seed = decode(jwk.priv)
  const expanded = createHash("shake256", { outputLength: 128 }).update(seed).update(Buffer.from([k, l])).digest()
  return { held: { seed }, copies: 1, signed: () => ({ "rho'": expanded.subarray(32, 96), K: expanded.subarray(96) }) }
}

function ed25519(jwk) {
  const order = (1n << 252n) + 27742317777372353535851937790883648493n, seed = decode(jwk.d)
  const little = (x, len) => reversed(bytes(x, len))
  const digest = hash("sha512", seed), scalar = Buffer.from(digest.subarray(0, 32))
  scalar[0] &= 248
  scalar[31] = (scalar[31] & 127) | 64
  const signed = (input, signature) => {
    const a = number(reversed(scalar)), wide = hash("sha512", digest.subarray(32), input), nonce = number(reversed(wide)) % order
    const k = number(reversed(hash("sha512", signature.subarray(0, 32), decode(jwk.x), input))) % order
    if (!little((nonce + k * a) % order, 32).equals(signature.subarray(32))) throw new Error("the values of Ed25519 do not make the signature")
    return { "digest of the seed": digest, scalar, "digest of the nonce": wide, nonce: little(nonce, 32), "k * scalar": little(k * a, 64), "s before the reduction": little(nonce + k * a, 64) }
  }
  return { held: { seed }, copies: 1, signed }
}

function shared(jwk) {
  const secret = decode(jwk.k)
  const padded = (byte) => Buffer.alloc(64, byte).map((x, i) => x ^ (secret[i] ?? 0))
  // The verifying key holds the second copy.
  return { held: { secret }, copies: 2, signed: () => ({ "inner padded secret": Buffer.from(padded(0x36)), "outer padded secret": Buffer.from(padded(0x5c)) }) }
}

const pair = (type, options, alg) => () => ({ ...generateKeyPairSync(type, options).privateKey.export({ format: "jwk" }), alg })

// The layers of `main.blood`, and `noble` for the algorithms that only that one has. `leaves` names the ones that leave parts of a key on the stack.
const layers = ["awslc", "unaudited"]
const algorithms = {
  HS256: { make: () => ({ kty: "oct", k: randomBytes(40).toString("base64url"), alg: "HS256" }), values: shared },
  RS256: { make: pair("rsa", { modulusLength: 2048 }, "RS256"), values: rsa },
  PS256: { make: pair("rsa", { modulusLength: 2048 }, "PS256"), values: rsa },
  ES256: { make: pair("ec", { namedCurve: "P-256" }, "ES256"), values: ecdsa(0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n), leaves: layers },
  EdDSA: { make: pair("ed25519", {}, "EdDSA"), values: ed25519, leaves: ["unaudited"] },
  ES256K: { make: pair("ec", { namedCurve: "secp256k1" }, "ES256K"), values: ecdsa(0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n), only: ["noble"] },
  "ML-DSA-65": { make: pair("ml-dsa-65", {}, "ML-DSA-65"), values: mlDsa(6, 5), only: ["noble"] },
}

// Eight equal bytes are no secret.
const isPadding = (chunk) => chunk.every((byte) => byte === chunk[0])

// The number of bytes of a value that the search looks for.
function sizeOf(value) {
  let size = 0
  for (let at = 0; at + 8 <= value.length; at += 8) if (!isPadding(value.subarray(at, at + 8))) size += 8
  return size
}

// Looks for each 8 bytes of a value on their own, because the compiler often keeps only a part of it, and in the other
// byte order, of 8 bytes and of 4. Gives the number of bytes of each value on the stack and on the heap.
function search(pid, stack, values) {
  const chunks = new Map(), first = new Uint8Array(1 << 24)
  for (const [name, value] of Object.entries(values)) {
    for (let at = 0; at + 8 <= value.length; at += 8) {
      const chunk = value.subarray(at, at + 8), swapped = reversed(chunk)
      if (isPadding(chunk)) continue
      for (const form of [chunk, swapped, Buffer.concat([swapped.subarray(4), swapped.subarray(0, 4)])]) {
        const key = form.readBigUInt64LE()
        if (chunks.has(key)) continue
        chunks.set(key, name)
        first[form.readUIntLE(0, 3)] = 1
      }
    }
  }
  const found = { stack: {}, heap: {} }
  const memory = openSync(`/proc/${pid}/mem`)
  for (const line of readFileSync(`/proc/${pid}/maps`, "utf8").trim().split("\n")) {
    const [, start, end, rights, name] = line.match(/^(\w+)-(\w+) (\S+) \S+ \S+ \S+\s*(.*)$/)
    if (!rights.startsWith("rw") || name.startsWith("[v")) continue
    const [from, to] = [BigInt(`0x${start}`), BigInt(`0x${end}`)]
    const place = from <= stack && stack < to ? found.stack : found.heap
    const part = Buffer.alloc(Number(to - from))
    for (let at = 0; at < part.length; ) {
      const got = readSync(memory, part, at, part.length - at, from + BigInt(at))
      if (got === 0) throw new Error("a part of the memory cannot be read")
      at += got
    }
    for (let at = 0; at + 8 <= part.length; at++) {
      if (first[part[at] | (part[at + 1] << 8) | (part[at + 2] << 16)] === 0) continue
      const value = chunks.get(part.readBigUInt64LE(at))
      if (value !== undefined) place[value] = (place[value] ?? 0) + 8
    }
  }
  closeSync(memory)
  return found
}

const isStopped = (pid) => readFileSync(`/proc/${pid}/stat`, "latin1").split(") ").at(-1).startsWith("T")

async function run(program, layer, name) {
  const { make, values, leaves = [] } = algorithms[name]
  const known = leaves.includes(layer)
  const jwk = make(), { held, copies, signed } = values(jwk)
  const text = {}
  for (const member of ["k", "priv", "d", "p", "q", "dp", "dq", "qi"]) if (jwk[member]) text[`base64url of ${member}`] = Buffer.from(jwk[member])
  const failures = [], left = new Set()
  let steps = 0

  const child = spawn(program, [layer], { env: {}, stdio: ["pipe", "pipe", "inherit"] })
  const ended = new Promise((resolve) => child.on("close", resolve))
  child.stdin.end(JSON.stringify(jwk).padEnd(JWK_LEN).repeat(2))
  for await (const message of child.stdout) {
    while (!isStopped(child.pid)) await new Promise((resolve) => setTimeout(resolve, 1))
    const [step, token] = message.subarray(8).toString().split("\n")
    steps++
    const dot = token.lastIndexOf(".")
    const between = token === "" ? {} : signed(token.slice(0, dot), decode(token.slice(dot + 1)))
    const { stack, heap } = search(child.pid, message.readBigUInt64LE(), { ...held, ...between, ...text })
    child.kill("SIGCONT")

    if (step === "a planted leak") {
      for (const value in text) for (const [place, found] of Object.entries({ stack, heap })) if (!found[value]) failures.push(`the search did not find the planted ${value} on the ${place}`)
      continue
    }
    for (const value in stack) {
      if (known && !(value in text)) left.add(value)
      else failures.push(`after ${step}, ${stack[value]} bytes of "${value}" are on the stack`)
    }
    // What the signer holds has to be there, else the search sees nothing. More of it is another copy.
    for (const value in { ...held, ...heap }) {
      const wanted = value in held && step !== "Signer.wipe" ? copies * sizeOf(held[value]) : 0
      if ((heap[value] ?? 0) !== wanted) failures.push(`after ${step}, ${heap[value] ?? 0} bytes of "${value}" are on the heap, and not ${wanted}`)
    }
  }
  if ((await ended) !== 0 || steps !== 5) failures.push("the program failed")
  return { name: `${name} with ${layer}`, failures, left: [...left] }
}

const program = process.argv[2]
for (const { name, failures, left } of await Promise.all(Object.entries(algorithms).flatMap(([name, { only = layers }]) => only.map((layer) => run(program, layer, name))))) {
  if (left.length > 0) console.log(`note  ${name}: the layer left parts of these on the stack: ${left.join(", ")}`)
  for (const failure of failures) console.log(`FAIL  ${name}: ${failure}`)
  if (failures.length === 0) console.log(`ok    ${name}`)
  else process.exitCode = 1
}

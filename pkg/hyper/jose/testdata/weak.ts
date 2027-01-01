// Private RSA keys that must not load, each with one fault and else with numbers that fit together.
//
//   node pkg/hyper/jose/testdata/weak.ts > pkg/hyper/jose/testdata/weak.json
import { checkPrimeSync, generatePrimeSync } from "node:crypto"

const b64 = (x: bigint) => {
  const hex = x.toString(16)
  return Buffer.from(hex.padStart(hex.length + (hex.length % 2), "0"), "hex").toString("base64url")
}
const inverse = (a: bigint, m: bigint) => {
  let [r0, r1, s0, s1] = [m, a % m, 0n, 1n]
  while (r1 > 0n) [r0, r1, s0, s1] = [r1, r0 % r1, s1, s0 - (r0 / r1) * s1]
  return r0 === 1n ? ((s0 % m) + m) % m : undefined
}
/** A prime of `bits` bits, of which the top two are set, that fits the exponent. */
const prime = (bits: number, e: bigint): bigint => {
  const p = generatePrimeSync(bits, { bigint: true })
  return p >> BigInt(bits - 2) === 3n && inverse(e, p - 1n) ? p : prime(bits, e)
}
const key = (why: string, p: bigint, q: bigint, e = 65537n) => {
  const d = inverse(e, (p - 1n) * (q - 1n))
  const qi = inverse(q, p)
  if (!d || !qi) return undefined
  const jwk = { kty: "RSA", n: b64(p * q), e: b64(e), d: b64(d), p: b64(p), q: b64(q), dp: b64(d % (p - 1n)), dq: b64(d % (q - 1n)), qi: b64(qi) }
  return { why, jwk: JSON.stringify(jwk) }
}

const e = 65537n
const p = prime(1024, e)
let near = p - 2n
while (!checkPrimeSync(near) || !inverse(e, near - 1n)) near -= 2n

let composite
while (!composite) composite = key("a prime that is none", prime(512, e) * prime(512, e), p)

const rows = [
  key("1024 bits", prime(512, e), prime(512, e)),
  key("an exponent of 3", prime(1024, 3n), prime(1024, 3n), 3n),
  key("primes that are close together", p, near),
  key("one short prime", prime(1536, e), prime(512, e)),
  composite,
]
console.log(JSON.stringify(rows, null, 1))

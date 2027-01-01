// The vectors of `extra.json`, and the cross-check in both directions: `ML-DSA-*` with `jose` for JavaScript, and `ES256K`
// with OpenSSL, because `jose` does not have it any more. It needs Node 24.7 or later.
//
//   bun add jose                                  in a folder outside the repo, with this file
//   node extra.ts make rfc9964.txt wycheproof.json > extra.json
//     https://www.rfc-editor.org/rfc/rfc9964.txt
//     https://github.com/C2SP/wycheproof/blob/main/testvectors_v1/ecdsa_secp256k1_sha256_p1363_test.json
//   blood test --show-output -k "for jose and OpenSSL" | node extra.ts check extra.json
import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto"
import { readFileSync } from "node:fs"
import * as jose from "jose"

const [command, ...files] = process.argv.slice(2)
const header = (alg: string) => ({ alg, kid: `js-${alg}`, typ: "JWT" })
const claims = { iss: "https://js.example", aud: ["api", "other"], sub: "ada", scope: "a b", iat: 1_700_000_000, exp: 4_000_000_000 }
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")

if (command === "make") {
  const [rfc, wycheproof] = files
  const appendix = readFileSync(rfc, "utf8").split("\nA.1.  JOSE")[1].split("\nA.2.  COSE")[0]
  const blocks = appendix.replaceAll("\n", "").match(/\{ *"priv".*?"raw_public_key": "\w+" *\}/g) ?? []
  const fromRfc = blocks.map((text) => JSON.parse(text)).map(({ jwk, jws }) => ({ alg: jwk.alg, jwk: JSON.stringify(jwk), jws }))

  const fromJs: { alg: string; jwk: string; jws: string }[] = []
  for (const alg of ["ML-DSA-44", "ML-DSA-65", "ML-DSA-87"]) {
    const { privateKey } = await jose.generateKeyPair(alg, { extractable: true })
    const jwk = { ...(await jose.exportJWK(privateKey)), alg, kid: `js-${alg}` }
    fromJs.push({ alg, jwk: JSON.stringify(jwk), jws: await new jose.SignJWT(claims).setProtectedHeader(header(alg)).sign(privateKey) })
  }
  // OpenSSL takes the high `s` as often as the low one, and the tests want one of each.
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" })
  const jwk = { ...privateKey.export({ format: "jwk" }), alg: "ES256K", kid: "js-ES256K" }
  for (const high of [false, true]) {
    for (;;) {
      const input = `${part(header("ES256K"))}.${part(claims)}`
      const signature = sign("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" })
      if (signature[32] >= 0x80 !== high) continue
      fromJs.push({ alg: "ES256K", jwk: JSON.stringify(jwk), jws: `${input}.${signature.toString("base64url")}` })
      break
    }
  }

  const pem = ["ml-dsa-44", "ml-dsa-65", "ml-dsa-87", "ec"].map((type) => {
    const { publicKey } = generateKeyPairSync(type as "ec", { namedCurve: "secp256k1" })
    const jwk = publicKey.export({ format: "jwk" })
    return { alg: jwk.alg ?? "ES256K", jwk: JSON.stringify(jwk), pem: publicKey.export({ format: "pem", type: "spki" }) }
  })

  const { testGroups } = JSON.parse(readFileSync(wycheproof, "utf8"))
  const signatures = testGroups.flatMap((g: any) => g.tests.map((t: any) => ({ id: t.tcId, point: g.publicKey.uncompressed, msg: t.msg, sig: t.sig, ok: t.result === "valid" })))
  console.log(JSON.stringify({ rfc: fromRfc, js: fromJs, pem, wycheproof: signatures }, null, 1))
}

if (command === "check") {
  let text = ""
  for await (const chunk of process.stdin) text += chunk
  const seen: string[] = []
  for (const [, key, token] of text.matchAll(/jwk (\{.*?\}) token (eyJ[\w.-]+)/g)) {
    const jwk = JSON.parse(key.replaceAll('\\"', '"'))
    if (jwk.d || jwk.priv) throw new Error("the key is private")
    if (jwk.alg === "ES256K") {
      const [head, payload, signature] = token.split(".")
      const good = verify("sha256", Buffer.from(`${head}.${payload}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))
      if (!good || JSON.parse(Buffer.from(payload, "base64url").toString()).sub !== "ada") throw new Error("OpenSSL refuses a token")
    } else {
      const { payload } = await jose.jwtVerify(token, await jose.importJWK(jwk, jwk.alg), { algorithms: [jwk.alg], audience: "api", typ: "JWT" })
      if (payload.sub !== "ada") throw new Error(`${jwk.alg}: wrong sub`)
      if ((await jose.calculateJwkThumbprint(jwk)) !== jwk.kid && !jwk.kid.startsWith("js-")) throw new Error(`${jwk.alg}: wrong thumbprint`)
    }
    seen.push(jwk.alg)
  }
  console.log(`accepted: ${seen.sort().join(" ")}`)
  if (new Set(seen).size !== 4) process.exitCode = 1
}

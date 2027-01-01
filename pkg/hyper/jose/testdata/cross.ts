// The cross-check with `jose` for JavaScript (https://github.com/panva/jose), in both directions.
//
//   bun add jose                                  in a folder outside the repo, with this file
//   bun cross.ts make > jose.json                 keys and tokens from JavaScript, for the tests
//   blood test --show-output -k "for jose for JavaScript" | bun cross.ts check jose.json
import * as jose from "jose"

const algs = ["HS256", "HS384", "HS512", "RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "EdDSA"]
const [command, file] = process.argv.slice(2)

if (command === "make") {
  const rows: { alg: string; jwk: string; jws: string }[] = []
  for (const alg of algs) {
    const made = await jose.generateKeyPair(alg, { extractable: true }).catch(() => null)
    const secret = made ? made.privateKey : await jose.generateSecret(alg, { extractable: true })
    const jwk = { ...(await jose.exportJWK(secret)), alg, kid: `js-${alg}` }
    const jws = await new jose.SignJWT({ scope: "a b" })
      .setProtectedHeader({ alg, kid: jwk.kid, typ: "JWT" })
      .setIssuer("https://js.example")
      .setAudience(["api", "other"])
      .setSubject("ada")
      .setIssuedAt(1_700_000_000)
      .setExpirationTime(4_000_000_000)
      .sign(secret)
    rows.push({ alg, jwk: JSON.stringify(jwk), jws })
  }
  console.log(JSON.stringify(rows, null, 1))
}

if (command === "check") {
  const keys = new Map((await Bun.file(file).json()).map((r: { alg: string; jwk: string }) => [r.alg, JSON.parse(r.jwk)]))
  const text = await Bun.stdin.text()
  const seen: string[] = []
  for (const [, token] of text.matchAll(/token (eyJ[\w.-]+)/g)) {
    const { alg } = jose.decodeProtectedHeader(token)
    const { d, p, q, dp, dq, qi, ...jwk } = keys.get(alg!) as jose.JWK
    const { payload } = await jose.jwtVerify(token, await jose.importJWK(jwk, alg), { algorithms: [alg!], audience: "api", typ: "JWT" })
    if (payload.sub !== "ada") throw new Error(`${alg}: wrong sub`)
    seen.push(alg!)
  }
  // Only AWS-LC has RSA, and the others come from both names.
  const missing = algs.filter((a) => seen.filter((x) => x === a).length < (/^[RP]S/.test(a) ? 1 : 2))
  if (missing.length > 0) throw new Error(`a token is missing for ${missing}`)
  console.log(`jose accepts ${seen.length} tokens with all ${algs.length} algorithms`)
}

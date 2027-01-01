// Takes the test vectors of WebAuthn Level 3, section 16, out of its source into `w3c.json`.
//
//   curl -fsSL https://raw.githubusercontent.com/w3c/webauthn/main/index.bs -o index.bs
//   node take.ts index.bs > w3c.json
import { readFileSync } from "node:fs"

const source = readFileSync(process.argv[2], "utf8")
const sections = source.split(/\n(?=## .*\{#sctn-test-vectors-)/).slice(1)
const hex = (text: string, name: string) => text.match(new RegExp(`^${name} = h'([0-9a-f]*)'`, "m"))?.[1]

const cases = sections.flatMap((section) => {
  const name = section.match(/\{#sctn-test-vectors-([\w-]+)\}/)![1]
  const [registration, authentication] = [...section.matchAll(/<xmp[^>]*>([\s\S]*?)<\/xmp>/g)].map((m) => m[1])
  if (!registration || !hex(registration, "attestationObject") || !authentication) return []
  return {
    name,
    challenge: hex(registration, "challenge"), id: hex(registration, "credential_id"),
    client: hex(registration, "clientDataJSON"), attestation: hex(registration, "attestationObject"),
    next_challenge: hex(authentication, "challenge"), next_client: hex(authentication, "clientDataJSON"),
    data: hex(authentication, "authenticatorData"), signature: hex(authentication, "signature"),
  }
})
console.log(JSON.stringify(cases, null, 1))

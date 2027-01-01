// Writes `taken.blood`: the private RSA operation of Blood's `pkg/tls`, which that package does
// not export. It copies whole definitions and changes only names: the namespace, and the prefix
// `tls.` for what `pkg/tls` does export. Run it after `blood pkg fetch`, from the root of the repo:
//
//   bun pkg/hyper/unaudited/take.ts          writes the file again
//   bun pkg/hyper/unaudited/take.ts check    fails when the file is not what the script writes
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const roots = ["rsa_ct_rr", "rsa_ct_mul_big", "mont_eq", "rsa_pss_em_into", "rsa_crt_sign", "rsa_ct_pub_modpow_into", "rsa_exponent", "rsa_digest_info", "rsa_secret_len", "rsa_push_slot", "rsa_push_be64"]
const exported = ["rsa_key_ok", "hkdf_extract", "hkdf_expand", "hash_into", "HashAlg", "Sha2", "BadSignature"]
const files = ["bytes", "ct", "mont", "rsa", "rsa_sign", "types"]
const target = "pkg/hyper/unaudited/taken.blood"

// Blood says where the package is, because a release can move the cache.
const { cache_path: dir, source } = JSON.parse(execFileSync("blood", ["--json", "pkg", "info", "tls"], { encoding: "utf8" }))
const commit = source.commit

const defs = new Map<string, string>()
for (const file of files) {
  const lines = readFileSync(join(dir, `${file}.blood`), "utf8").split("\n")
  let lead: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (/^(\/\/\/|@)/.test(lines[i])) {
      lead.push(lines[i])
      continue
    }
    const name = lines[i].match(/^(?:priv|pub) (?:fn|const) (\w+)[(<:]/)?.[1]
    if (name) {
      const from = i
      const isOpen = lines[i].startsWith("priv const") ? false : !/\}\s*(\/\/.*)?$/.test(lines[i])
      while (isOpen && lines[i] !== "}") i++
      defs.set(name, [...lead, ...lines.slice(from, i + 1)].join("\n"))
    }
    lead = []
  }
}

const wanted = new Set<string>()
const code = (text: string) => text.replace(/\/\/.*$/gm, "")
const visit = (name: string) => {
  if (wanted.has(name) || exported.includes(name) || !defs.has(name)) return
  wanted.add(name)
  for (const [word] of code(defs.get(name)!).matchAll(/\b\w+\b/g)) visit(word)
}
for (const root of roots) {
  if (!defs.has(root)) throw new Error(`pkg/tls has no ${root}`)
  visit(root)
}

const license = `/// The private RSA operation of Blood's \`pkg/tls\`, UNAUDITED, copied by \`take.ts\`. Do not edit it.
///
/// From https://github.com/anomalyco/blood at the commit ${commit}.
///
/// MIT License
///
/// Copyright (c) 2026 Anomaly
///
/// Permission is hereby granted, free of charge, to any person obtaining a copy
/// of this software and associated documentation files (the "Software"), to deal
/// in the Software without restriction, including without limitation the rights
/// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
/// copies of the Software, and to permit persons to whom the Software is
/// furnished to do so, subject to the following conditions:
///
/// The above copyright notice and this permission notice shall be included in all
/// copies or substantial portions of the Software.
///
/// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
/// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
/// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
/// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
/// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
/// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
/// SOFTWARE.
namespace hyper.unaudited
`
const names = new RegExp(`(?<![\\w.])(${exported.join("|")})\\b`, "g")
const body = [...defs].filter(([name]) => wanted.has(name)).map(([, text]) => text.replace(names, "tls.$1"))
const out = `${license}\n${body.join("\n\n")}\n`

if (process.argv[2] === "check") {
  if (readFileSync(target, "utf8") !== out) throw new Error(`${target} is not what take.ts writes`)
  console.log(`${target} has ${wanted.size} definitions of ${commit}, unchanged`)
} else {
  writeFileSync(target, out)
}

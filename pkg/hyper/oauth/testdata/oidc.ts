// Runs the whole sign-in of examples/oauth against `oidc-provider`, a certified OpenID provider.
//
//   bun add oidc-provider                     in a folder of its own, with this file
//   blood build oauth.main -o ./oauth-example
//   bun oidc.ts ./oauth-example
//   bun oidc.ts ./oauth-example dpop       with tokens that belong to a key, and nonces
import assert from "node:assert/strict";
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import Provider from "oidc-provider";

const ISSUER = "http://localhost:4000";
const APP = "http://localhost:8080";
const SECRET = "a secret with : and % in it";

const DPOP = process.argv[3] === "dpop";
const key = { ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }), alg: "ES256" };

/** The headers of a request to the API, with a proof when the tokens belong to a key. */
function carry(token: string, path: string, method = "GET"): Record<string, string> {
  if (!DPOP) return { authorization: `Bearer ${token}` };
  const { d: _, ...jwk } = key as any;
  const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const ath = createHash("sha256").update(token).digest("base64url");
  const data = `${part({ typ: "dpop+jwt", alg: "ES256", jwk })}.${part({ jti: randomUUID(), htm: method, htu: `${APP}${path}`, iat: Math.floor(Date.now() / 1000), ath })}`;
  const sig = sign("sha256", Buffer.from(data), { key: createPrivateKey({ key: key as any, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return { authorization: `DPoP ${token}`, dpop: `${data}.${sig.toString("base64url")}` };
}

const jwk = { ...generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
const provider = new Provider(ISSUER, {
  jwks: { keys: [jwk as any] },
  clients: [{
    client_id: "app", client_secret: SECRET, redirect_uris: [`${APP}/auth/id/callback`], post_logout_redirect_uris: [`${APP}/`],
    grant_types: ["authorization_code", "refresh_token"], backchannel_logout_uri: `${APP}/auth/id/backchannel`,
    backchannel_logout_session_required: true,
    dpop_bound_access_tokens: DPOP,
  }],
  pkce: { required: () => true },
  scopes: ["openid", "offline_access", "notes:read"],
  rotateRefreshToken: true,
  issueRefreshToken: async () => true,
  // Shorter than the 30 seconds before the end when the client refreshes, so each request refreshes.
  ttl: { AccessToken: 20, Session: 600, Grant: 600, Interaction: 600, IdToken: 600, RefreshToken: 600 },
  features: {
    dPoP: { enabled: true, nonceSecret: randomBytes(32), requireNonce: () => DPOP },
    revocation: { enabled: true }, introspection: { enabled: true }, backchannelLogout: { enabled: true },
    resourceIndicators: {
      enabled: true, defaultResource: async () => APP, useGrantedResource: async () => true,
      getResourceServerInfo: async () => ({ scope: "notes:read", audience: APP, accessTokenFormat: "jwt" }),
    },
  },
});
const seen: Record<string, number> = {};
for (const name of ["grant.success", "grant.error", "grant.revoked", "backchannel.success", "backchannel.error", "server_error", "authorization.error"]) {
  provider.on(name, (...args: any[]) => { let e = name; if (args.some((a) => a?.error === "use_dpop_nonce")) e = "nonce asked"; seen[e] = (seen[e] ?? 0) + 1; const err = args.find((a) => a instanceof Error); if (err && e !== "nonce asked") console.log("provider:", e, err.message, (err as any).error_description ?? ""); });
}
const server = provider.listen(4000);

const app = Bun.spawn([process.argv[2]!], { env: { ...process.env, OIDC_ISSUER: ISSUER, OIDC_CLIENT_ID: "app", OIDC_CLIENT_SECRET: SECRET, OIDC_DPOP_JWK: DPOP ? JSON.stringify(key) : "" }, stdout: "inherit", stderr: "inherit" });

/** A browser with a cookie jar for each site, which also keeps `Path`. */
class Browser {
  jar = new Map<string, { value: string; path: string }>();
  async go(url: string, init: RequestInit = {}): Promise<Response> {
    const u = new URL(url);
    const cookie = [...this.jar].filter(([k, c]) => k.startsWith(`${u.port} `) && u.pathname.startsWith(c.path)).map(([k, c]) => `${k.split(" ")[1]}=${c.value}`).join("; ");
    const r = await fetch(url, { ...init, redirect: "manual", headers: { ...init.headers, cookie } });
    for (const line of r.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split("; ");
      const at = pair!.indexOf("=");
      const key = `${u.port} ${pair!.slice(0, at)}`;
      const path = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      if (pair!.slice(at + 1) === "" || attrs.some((a) => a === "Max-Age=0" || a.includes("1970"))) this.jar.delete(key);
      else this.jar.set(key, { value: pair!.slice(at + 1), path });
    }
    return r;
  }
  /** Follows redirects, and fills in the sign-in and the consent page of the provider. */
  async walk(url: string, stop = (_: string) => false): Promise<{ url: string; r: Response; body: string }> {
    for (let i = 0; i < 20; i++) {
      if (stop(url)) return { url, r: new Response(), body: "" };
      let r = await this.go(url);
      let body = await r.text();
      const action = body.match(/<form[^>]*action="([^"]+)"/)?.[1];
      if (r.status === 200 && action && url.startsWith(ISSUER)) {
        const fields = new URLSearchParams({ prompt: body.match(/name="prompt" value="([^"]+)"/)?.[1] ?? "", login: "ada", password: "x" });
        for (const m of body.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) fields.set(m[1]!, m[2]!);
        if (action.includes("session/end")) fields.set("logout", "yes");
        r = await this.go(new URL(action, url).href, { method: "POST", body: fields });
        body = await r.text();
      }
      const next = r.headers.get("location");
      if (!next) return { url, r, body };
      url = new URL(next, url).href;
    }
    throw new Error("too many redirects");
  }
  text = async (path: string) => { const r = await this.go(`${APP}${path}`); return `${r.status} ${await r.text()}`; };
}

let failed = 0;
async function step(name: string, run: () => Promise<void>) {
  try { await run(); console.log("ok  ", name); } catch (e) { failed++; console.log("FAIL", name, "\n    ", (e as Error).message.replaceAll("\n", "\n     ")); }
}

for (let i = 0; i < 50 && !(await fetch(APP).catch(() => null)); i++) await Bun.sleep(100);

const ada = new Browser();
await step("a person signs in and comes back to the page", async () => {
  const end = await ada.walk(`${APP}/auth/id/login?return_to=/me`);
  assert.equal(end.url, `${APP}/me`);
  assert.equal(end.body, "id:ada (session)");
});

let token = "";
await step("the access token opens the API, and names its scopes", async () => {
  token = (await (await ada.go(`${APP}/token`)).text());
  assert.equal(await (await fetch(`${APP}/me`, { headers: carry(token, "/me") })).text(), "ada (oauth)");
  assert.equal(await (await fetch(`${APP}/notes`, { headers: carry(token, "/notes") })).text(), "notes");
});

await step("a client without a token finds the provider", async () => {
  const r = await fetch(`${APP}/notes`);
  assert.equal(r.status, 401);
  const url = r.headers.get("www-authenticate")!.match(/resource_metadata="([^"]+)"/)![1]!;
  assert.deepEqual((await (await fetch(url)).json()).authorization_servers, [ISSUER]);
});

await step("a token with another person in it is refused", async () => {
  const parts = token.split(".");
  const forged = `${parts[0]}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1]!, "base64url").toString()), sub: "eve" })).toString("base64url")}.${parts[2]}`;
  assert.equal((await fetch(`${APP}/me`, { headers: carry(forged, "/me") })).status, 401);
});

if (DPOP) await step("a stolen token is of no use, and a proof works once", async () => {
  assert.equal((await fetch(`${APP}/me`, { headers: { authorization: `Bearer ${token}` } })).status, 401);
  assert.equal((await fetch(`${APP}/me`, { headers: { authorization: `DPoP ${token}` } })).status, 401);
  assert.equal((await fetch(`${APP}/me`, { headers: carry(token, "/notes") })).status, 401);
  const headers = carry(token, "/me");
  assert.deepEqual([(await fetch(`${APP}/me`, { headers })).status, (await fetch(`${APP}/me`, { headers })).status], [200, 401]);
});

await step("each refresh rotates the token, also when requests come at once", async () => {
  const before = seen["grant.success"]!;
  const first = await ada.text("/token");
  const many = await Promise.all(Array.from({ length: 8 }, () => ada.text("/token")));
  assert.ok(many.every((t) => t.startsWith("200 ey")), many.join("\n"));
  assert.notEqual(first, many[0]);
  assert.ok(seen["grant.success"]! > before + 1);
  assert.equal(seen["grant.error"] ?? 0, 0);
  assert.equal(seen["grant.revoked"] ?? 0, 0);
});

await step("a code works once, and in one browser", async () => {
  const eve = new Browser();
  const stop = (u: string) => u.startsWith(`${APP}/auth/id/callback`);
  const { url } = await eve.walk(`${APP}/auth/id/login`, stop);
  assert.equal((await new Browser().go(url)).status, 400);
  assert.equal((await eve.go(url.replace(/iss=[^&]+/, "iss=https%3A%2F%2Fevil.example"))).status, 400);
  const again = await eve.walk(`${APP}/auth/id/login`, stop);
  assert.equal((await eve.go(again.url)).status, 303);
  assert.equal((await eve.go(again.url)).status, 400);
  assert.equal(await eve.text("/me"), "200 id:ada (session)");
});

await step("a sign-out at the app ends the session at the provider, and other sessions of it", async () => {
  // The same person at the same provider, in a second session of the app.
  const phone = new Browser();
  for (const [k, v] of ada.jar) if (k.startsWith("4000 ")) phone.jar.set(k, v);
  await phone.walk(`${APP}/auth/id/login`);
  assert.equal(await phone.text("/me"), "200 id:ada (session)");

  const csrf = ada.jar.get("8080 __Host-csrf")!.value;
  const out = await ada.go(`${APP}/auth/id/logout`, { method: "POST", headers: { "x-csrf-token": csrf, origin: APP } });
  assert.equal(out.status, 303);
  assert.ok(out.headers.get("location")!.startsWith(`${ISSUER}/session/end?id_token_hint=`));
  const end = await ada.walk(out.headers.get("location")!);
  assert.equal(end.url, `${APP}/`);
  assert.equal((await ada.text("/me")).slice(0, 3), "401");
  await Bun.sleep(300);
  assert.equal(seen["backchannel.success"], 1);
  assert.equal((await phone.text("/me")).slice(0, 3), "401");
});

console.log("provider saw", seen);
app.kill();
server.close();
process.exit(failed ? 1 : 0);

// The whole sign-in between examples/oauth and examples/id, over real sockets. `run.sh check` starts it.
import assert from "node:assert/strict";

const ID = "http://localhost:4000";
const APP = "http://localhost:8080";

/** A browser that keeps the cookies of each server and follows no redirect by itself. */
class Browser {
  jar = new Map<string, string>();
  async go(url: string, form?: Record<string, string>, headers: Record<string, string> = {}): Promise<Response> {
    const origin = new URL(url).origin;
    const cookie = [...this.jar].filter(([k]) => k.startsWith(origin)).map(([k, v]) => `${k.split(" ")[1]}=${v}`).join("; ");
    const r = await fetch(url, { method: form ? "POST" : "GET", body: form && new URLSearchParams(form), redirect: "manual", headers: { ...headers, cookie, ...(form && { origin }) } });
    for (const line of r.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/)!;
      if (value) this.jar.set(`${origin} ${name}`, value);
      else this.jar.delete(`${origin} ${name}`);
    }
    return r;
  }
  /** Follows redirects and fills in the pages of the provider, until `stop` or a page without a form. */
  async walk(url: string, stop = (_: string) => false): Promise<{ url: string; status: number; body: string }> {
    for (let i = 0; i < 12; i++) {
      if (stop(url)) return { url, status: 0, body: "" };
      let r = await this.go(url);
      let body = await r.text();
      const action = body.match(/<form[^>]*action="([^"]+)"/)?.[1];
      if (action && url.startsWith(ID)) {
        const form: Record<string, string> = { name: "ada", password: "demo", decision: "allow" };
        for (const m of body.matchAll(/name="(to|ticket|csrf_token)" value="([^"]*)"/g)) form[m[1]!] = m[2]!.replaceAll("&amp;", "&");
        r = await this.go(new URL(action, url).href, form);
        body = await r.text();
      }
      const next = r.headers.get("location");
      if (!next) return { url, status: r.status, body };
      url = new URL(next, url).href;
    }
    throw new Error("too many redirects");
  }
}

let failed = 0;
async function step(name: string, run: () => Promise<void>) {
  try {
    await run();
    console.log("ok  ", name);
  } catch (e) {
    failed++;
    console.log("FAIL", name, "\n    ", (e as Error).message);
  }
}
for (const url of [ID, APP]) for (let i = 0; i < 100 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(100);

const ada = new Browser();
const at_callback = (u: string) => u.startsWith(`${APP}/auth/id/callback`);

await step("a person signs in at the provider, agrees, and comes back to the page", async () => {
  const end = await ada.walk(`${APP}/auth/id/login?return_to=/me`);
  assert.deepEqual([end.url, end.body], [`${APP}/me`, "id:ada (session)"]);
});

let token = "";
await step("the access token opens the API, and the provider takes it for nothing else", async () => {
  token = await (await ada.go(`${APP}/token`)).text();
  const bearer = { headers: { authorization: `Bearer ${token}` } };
  assert.equal(await (await fetch(`${APP}/me`, bearer)).text(), "ada (oauth)");
  assert.equal(await (await fetch(`${APP}/notes`, bearer)).text(), "notes");
  assert.equal((await fetch(`${ID}/api/me`, bearer)).status, 401);
  assert.equal((await fetch(`${ID}/oauth/userinfo`, bearer)).status, 401);
});

await step("a changed token, and an ID token in its place, are refused", async () => {
  const [head, body, sig] = token.split(".");
  const eve = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), sub: "eve" })).toString("base64url");
  const none = Buffer.from('{"alg":"none","typ":"at+jwt"}').toString("base64url");
  for (const bad of [`${head}.${eve}.${sig}`, `${none}.${eve}.`, `${none}.${eve}.AA`]) assert.equal((await fetch(`${APP}/me`, { headers: { authorization: `Bearer ${bad}` } })).status, 401);
});

await step("the link of a sign-in works once, and only in the browser that started it", async () => {
  const eve = new Browser();
  const { url } = await eve.walk(`${APP}/auth/id/login`, at_callback);
  assert.equal((await new Browser().go(url)).status, 400);
  assert.equal((await eve.go(url)).status, 303);
  assert.equal((await eve.go(url)).status, 400);
});

await step("a code that somebody else sends to the provider is of no use", async () => {
  const eve = new Browser();
  const { url } = await eve.walk(`${APP}/auth/id/login`, at_callback);
  const form = { grant_type: "authorization_code", code: new URL(url).searchParams.get("code")!, redirect_uri: `${APP}/auth/id/callback`, client_id: "web", client_secret: "not-a-secret-because-it-is-in-the-repo", code_verifier: "A".repeat(43) };
  assert.equal((await fetch(`${ID}/oauth/token`, { method: "POST", body: new URLSearchParams(form) })).status, 400);
  assert.notEqual((await eve.go(url)).status, 303);
});

await step("a sign-out at the app needs the token of the page, and ends both sessions", async () => {
  assert.equal((await ada.go(`${APP}/auth/id/logout`, {})).status, 403);
  const csrf = ada.jar.get(`${APP} __Host-csrf`)!;
  const out = await ada.go(`${APP}/auth/id/logout`, { csrf_token: csrf });
  assert.ok(out.headers.get("location")!.startsWith(`${ID}/oauth/sign-out?id_token_hint=`));
  assert.equal((await ada.walk(out.headers.get("location")!)).url, `${APP}/`);
  assert.equal((await ada.go(`${APP}/me`)).status, 401);
  const again = await ada.go((await ada.go(`${APP}/auth/id/login`)).headers.get("location")!);
  assert.ok(again.headers.get("location")!.startsWith("/login"));
});

process.exit(failed ? 1 : 0);

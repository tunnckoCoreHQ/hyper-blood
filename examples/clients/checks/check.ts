import { ApiError, Client, ItemMissingError, NameTakenError, ShopClosedError, UnauthorizedError, ForbiddenError, ValidationFailedError, type Item } from "./shop.ts"

declare const process: { env: Record<string, string | undefined> }
const baseUrl = process.env["BASE_URL"] ?? ""

function same(got: unknown, want: unknown): void {
  const show = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (typeof v === "bigint" ? `${v}n` : v))
  if (show(got) !== show(want)) throw new Error(`got ${show(got)}, want ${show(want)}`)
}

async function fails<E extends ApiError>(kind: new (...args: never[]) => E, call: Promise<unknown>): Promise<E> {
  try {
    await call
  } catch (error) {
    if (error instanceof kind) return error
    throw error
  }
  throw new Error(`expected ${kind.name}`)
}

const shop = new Client({ baseUrl, auth: { bearer: "s3cret" } })
const max = 18446744073709551615n
const min = -9223372036854775808n

const lamp = await shop.items.get({ id: max })
same([lamp.id, lamp.inStock, lamp.name, lamp.size, lamp.price], [max, min, "Lamp é", "extra-large", 9.5])
same([lamp.payment, lamp.events, lamp.notes, lamp.class], [{ type: "Cash" }, ["Deleted"], [null, "x"], "a"])
const missing = await fails(ItemMissingError, shop.items.get({ id: 0n }))
same([missing.status, missing.code, missing.message], [404, "item_missing", "There is no item with this id."])
same((await fails(ShopClosedError, shop.items.get({ id: 1n }))).status, 503)

same(await shop.items.list({ tenant: "acme" }), ["0", "-", "", "acme", "-"])
same(
  await shop.items.list({ tenant: "acme", limit: 5, size: "small", tags: ["a&b", "c d"], sid: "s1" }),
  ["5", "small", "a&b+c d", "acme", "s1"],
)
const invalid = await fails(ValidationFailedError, shop.items.list({ tenant: "acme", limit: 500 }))
same([invalid.status, invalid.issues[0]?.path], [400, "query.limit"])

same(await shop.items.labels(), ["", "", ""])
same(await shop.items.labels({ labels: ["a b"], ranks: [7], tags: ["x,y"] }), ["a b", "7", "x,y"])
same(await shop.items.labels({ labels: ["a", "b&c", "d=e"], ranks: [1, 2, 3], tags: ["x", "y", "z"] }), ["a|b&c|d=e", "1|2|3", "x|y|z"])
for (const item of ["a,b", "", " "]) {
  same(await shop.items.labels({ labels: ["ok", item] }).then(() => "sent", (error: unknown) => error instanceof TypeError), true)
}

same(await shop.items.search({ q: "é+ä&=" }), { q: "é+ä&=", limit: 20, sizes: [] })
const search = { q: "5", limit: 7, after: max, exact: true, sizes: ["small", "extra-large"] as const }
same(await shop.items.search({ ...search, sizes: [...search.sizes] }), search)

const item: Item = {
  id: max, name: 'a "b" \\ \n', price: 0.25, size: "small", inStock: min, class: "c", onSale: true, stars: 5, tags: ["x"],
  payment: { type: "Card", number: "4242", month: 12 },
  events: [{ Created: { id: max } }, { Moved: { from: "a", to: "b" } }, "Deleted"],
  parts: [{ ...lamp, payment: { type: "Transfer", iban: "DE1" } }],
  counts: { "a b": max }, notes: ["n", null], extra: { deep: [1, "2", null, 12345678901234567890n] },
}
same(await shop.items.add({ body: item }), item)
const taken = await fails(NameTakenError, shop.items.add({ body: { ...item, name: "taken" } }))
same([taken.status, taken.fix], [409, "Choose another name."])
const nameless = await fails(ValidationFailedError, shop.items.add({ body: { ...item, name: "" } }))
same(nameless.issues, [{ path: "body.name", code: "too_short", message: "must have at least 1 characters" }])

same(await shop.items.rename({ id: 7n, body: "new" }), "7 is new")
await fails(ItemMissingError, shop.items.rename({ id: 0n, body: "new" }))
same(await shop.items.delete({ id: 7n }), undefined)
await fails(ItemMissingError, shop.items.delete({ id: 0n }))
same([await shop.items.count({ size: "small" }), await shop.items.count({ size: "extra-large" })], [1n, max])
same(await shop.items.events({ body: [{ Moved: { from: "a", to: "b" } }, "Deleted", "Deleted"] }), { "a>b": 1n, deleted: 2n })
same([await shop.items.nickname({ of: "ada" }), await shop.items.nickname({ of: "nobody" })], ["little ada", null])
same(await shop.items.echo({ body: { a: [1.5, max] } }), { a: [1.5, max] })

same(await shop.files.read({ path: "a b/ü.txt" }), "file a b/ü.txt")
for (const path of ["..", "a/../b", ""]) {
  same(await shop.files.read({ path }).then(() => "sent", (error: unknown) => error instanceof TypeError), true)
}
same([...(await shop.files.upload({ body: new Uint8Array([0, 255, 10]) }))], [0, 255, 10])
const whole = await shop.files.export()
same([whole.status, whole.headers.get("x-rows"), await whole.text()], [200, "1", "id,name\n"])
same((await shop.files.moved()).status, 302)

same(await shop.access.login({ body: { user: "ada&co", password: "p w" } }), "ada&co:p w:false")
same(await shop.access.old(), "old")
same(await shop.health.health(), "ok")
same("hidden" in shop.access, false)

const asked = async (auth: ConstructorParameters<typeof Client>[0]) => (await new Client({ baseUrl, ...auth }).access.me()).scheme
same(
  [
    await asked({ auth: { bearer: "s3cret" } }),
    await asked({ auth: async () => ({ basic: { username: "ada", password: "päss" } }) }),
    await asked({ auth: { apiKey: { value: "s3cret" } } }),
    await asked({ auth: { cookies: { session: "s3cret" } } }),
  ],
  ["bearer", "basic", "api_key", "cookie"],
)
same((await fails(UnauthorizedError, new Client({ baseUrl }).access.me())).status, 401)
same((await fails(ForbiddenError, new Client({ baseUrl, auth: { apiKey: { value: "s3cret" } } }).items.add({ body: item }))).status, 403)

const late = await shop.access.slow({ timeout: 100 }).then(() => "answered", (error: unknown) => (error as Error).name)
same(late, "TimeoutError")
const stub = new Client({ baseUrl: "http://stub/", fetch: async (url, init) => new Response(`${init.method} ${url}`, { status: 502 }) })
const gateway = await fails(ApiError, stub.access.old())
same([gateway.status, gateway.code, gateway.body], [502, "unknown", "GET http://stub/old"])

// @ts-expect-error the id is required
void (() => shop.items.get())
// @ts-expect-error not a size
void (() => shop.items.count({ size: "huge" }))
console.log("typescript: every operation and every failure")

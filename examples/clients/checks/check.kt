import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import shop.*
import java.net.http.HttpTimeoutException
import java.time.Duration

fun same(got: Any?, want: Any?) = check(got == want) { "got $got, want $want" }

inline fun <reified E : Throwable> fails(call: () -> Unit): E {
    try {
        call()
    } catch (error: Throwable) {
        return error as? E ?: throw error
    }
    error("expected ${E::class}")
}

fun main() {
    val base = System.getenv("BASE_URL")
    val bearer = Auth(bearer = "s3cret")
    val api = Client(base) { bearer }
    val most = ULong.MAX_VALUE
    val least = Long.MIN_VALUE

    val lamp = api.items.get(most)
    same(listOf(lamp.id, lamp.inStock, lamp.name, lamp.size, lamp.price), listOf(most, least, "Lamp é", Size.ExtraLarge, 9.5))
    same(listOf(lamp.payment, lamp.events, lamp.notes, lamp.class_, lamp.extra), listOf(PaymentCash, listOf(EventDeleted), listOf(null, "x"), "a", JsonNull))
    val missing = fails<ItemMissingException> { api.items.get(0u) }
    same(listOf(missing.status, missing.code, missing.message), listOf(404, "item_missing", "There is no item with this id."))
    same(fails<ShopClosedException> { api.items.get(1u) }.status, 503)

    same(api.items.list("acme"), listOf("0", "-", "", "acme", "-"))
    same(api.items.list("acme", limit = 5u, size = Size.Small, tags = listOf("a&b", "c d"), sid = "s1"), listOf("5", "small", "a&b+c d", "acme", "s1"))
    val invalid = fails<ValidationFailedException> { api.items.list("acme", limit = 500u) }
    same(listOf(invalid.status, invalid.issues[0].path), listOf(400, "query.limit"))

    same(api.items.labels(), listOf("", "", ""))
    same(api.items.labels(labels = listOf("a b"), ranks = listOf(7u), tags = listOf("x,y")), listOf("a b", "7", "x,y"))
    val three = api.items.labels(labels = listOf("a", "b&c", "d=e"), ranks = listOf(1u, 2u, 3u), tags = listOf("x", "y", "z"))
    same(three, listOf("a|b&c|d=e", "1|2|3", "x|y|z"))
    for (item in listOf("a,b", "", " ")) fails<IllegalArgumentException> { api.items.labels(labels = listOf("ok", item)) }

    same(api.items.search("é+ä&=*~"), Search("é+ä&=*~", limit = 20u, sizes = emptyList()))
    val sizes = listOf(Size.Small, Size.ExtraLarge)
    same(api.items.search("5", limit = 7u, after = most, exact = true, sizes = sizes), Search("5", 7u, most, true, sizes))

    val item = Item(
        id = most, name = "a \"b\" \\ \n \$x", price = 0.25, size = Size.Small, inStock = least, class_ = "c", onSale = true, stars = 5u, tags = listOf("x"),
        payment = PaymentCard("4242", 12u), events = listOf(EventCreated(most), EventMoved("a", "b"), EventDeleted),
        parts = listOf(lamp.copy(payment = PaymentTransfer("DE1"))), counts = mapOf("a b" to most), notes = listOf("n", null),
        extra = Json.parseToJsonElement("""{"deep":[1,"2",null,12345678901234567890]}"""),
    )
    same(api.items.add(item), item)
    val taken = fails<NameTakenException> { api.items.add(item.copy(name = "taken")) }
    same(listOf(taken.status, taken.fix), listOf(409, "Choose another name."))
    val nameless = fails<ValidationFailedException> { api.items.add(item.copy(name = "")) }
    same(nameless.issues, listOf(Issue("body.name", "too_short", "must have at least 1 characters")))

    same(api.items.rename(7u, "new"), "7 is new")
    fails<ItemMissingException> { api.items.rename(0u, "new") }
    api.items.delete(7u)
    fails<ItemMissingException> { api.items.delete(0u) }
    same(listOf(api.items.count(Size.Small), api.items.count(Size.ExtraLarge)), listOf(1uL, most))
    same(api.items.events(listOf(EventMoved("a", "b"), EventDeleted, EventDeleted)), mapOf("a>b" to 1uL, "deleted" to 2uL))
    same(listOf(api.items.nickname("ada"), api.items.nickname("nobody")), listOf("little ada", null))
    val any = Json.parseToJsonElement("""{"a":[1.5,18446744073709551615]}""")
    same(api.items.echo(any), any)

    same(api.files.read("a b/ü.txt"), "file a b/ü.txt")
    for (path in listOf("..", "a/../b", "")) fails<IllegalArgumentException> { api.files.read(path) }
    same(api.files.upload(byteArrayOf(0, -1, 10)).toList(), listOf<Byte>(0, -1, 10))
    val whole = api.files.export()
    same(listOf(whole.status, whole.headers["x-rows"], whole.body.decodeToString()), listOf(200, "1", "id,name\n"))
    same(api.files.moved().status, 302)

    same(api.access.login(Login("ada&co", "p w")), "ada&co:p w:false")
    @Suppress("DEPRECATION")
    same(api.access.old(), "old")
    same(api.health.health(), "ok")
    same(api.access.javaClass.methods.any { it.name == "hidden" }, false)

    val auths = listOf(bearer, Auth(basic = "ada" to "päss"), Auth(apiKey = "s3cret"), Auth(cookies = mapOf("session" to "s3cret")))
    same(auths.map { auth -> Client(base) { auth }.access.me().scheme }, listOf("bearer", "basic", "api_key", "cookie"))
    same(auths.toString().contains("s3cret"), false)
    same(fails<UnauthorizedException> { Client(base).access.me() }.status, 401)
    same(fails<ForbiddenException> { Client(base) { auths[2] }.items.add(item) }.status, 403)

    fails<HttpTimeoutException> { Client(base, timeout = Duration.ofMillis(100)).access.slow() }
    val stub = Client("http://stub/", transport = { Response(502, emptyMap(), "${it.method} ${it.url}".toByteArray()) })
    @Suppress("DEPRECATION")
    val gateway = fails<ApiException> { stub.access.old() }
    same(listOf(gateway.status, gateway.code, gateway.body), listOf(502, "unknown", "GET http://stub/old"))
    println("kotlin: every operation and every failure")
}

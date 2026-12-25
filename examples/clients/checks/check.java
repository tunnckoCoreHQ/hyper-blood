import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigInteger;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;
import shop.Shop;
import shop.Shop.*;

public final class Check {
    interface Act {
        void run() throws Exception;
    }

    static void same(Object got, Object want) {
        if (!Objects.deepEquals(got, want)) throw new AssertionError("got " + got + ", want " + want);
    }

    static <E extends Throwable> E fails(Class<E> kind, Act act) throws Exception {
        try {
            act.run();
        } catch (Throwable error) {
            if (kind.isInstance(error)) return kind.cast(error);
            throw error;
        }
        throw new AssertionError("expected " + kind);
    }

    public static void main(String[] args) throws Exception {
        var json = new ObjectMapper();
        var base = System.getenv("BASE_URL");
        var api = new Shop(base, Auth.bearer("s3cret"));
        var most = new BigInteger("18446744073709551615");
        var least = Long.MIN_VALUE;
        var one = BigInteger.ONE;
        var none = BigInteger.ZERO;
        var seven = BigInteger.valueOf(7);

        var lamp = api.items().get(most);
        same(List.of(lamp.id(), lamp.inStock(), lamp.name(), lamp.size(), lamp.price()), List.of(most, least, "Lamp é", Size.ExtraLarge, 9.5));
        same(List.of(lamp.payment(), lamp.events(), lamp.notes(), lamp.class_()), List.of(new PaymentCash(), List.of(new EventDeleted()), Arrays.asList(null, "x"), "a"));
        var missing = fails(ItemMissingException.class, () -> api.items().get(none));
        same(List.of(missing.status(), missing.code(), missing.getMessage()), List.of(404, "item_missing", "There is no item with this id."));
        same(fails(ShopClosedException.class, () -> api.items().get(one)).status(), 503);

        same(api.items().list("acme"), List.of("0", "-", "", "acme", "-"));
        var options = new ItemsListOptions().limit(5).size(Size.Small).tags(List.of("a&b", "c d")).sid("s1");
        same(api.items().list("acme", options), List.of("5", "small", "a&b+c d", "acme", "s1"));
        var invalid = fails(ValidationFailedException.class, () -> api.items().list("acme", new ItemsListOptions().limit(500)));
        same(List.of(invalid.status(), invalid.issues().get(0).path()), List.of(400, "query.limit"));

        same(api.items().labels(), List.of("", "", ""));
        same(api.items().labels(new ItemsLabelsOptions().labels(List.of("a b")).ranks(List.of(7L)).tags(List.of("x,y"))), List.of("a b", "7", "x,y"));
        var three = new ItemsLabelsOptions().labels(List.of("a", "b&c", "d=e")).ranks(List.of(1L, 2L, 3L)).tags(List.of("x", "y", "z"));
        same(api.items().labels(three), List.of("a|b&c|d=e", "1|2|3", "x|y|z"));
        for (var item : List.of("a,b", "", " ")) fails(IllegalArgumentException.class, () -> api.items().labels(new ItemsLabelsOptions().labels(List.of("ok", item))));

        same(api.items().search("é+ä&=*~"), new Search("é+ä&=*~").withLimit(20L).withSizes(List.of()));
        var sizes = List.of(Size.Small, Size.ExtraLarge);
        same(api.items().search("5", new ItemsSearchOptions().limit(7).after(most).exact(true).sizes(sizes)), new Search("5", 7L, most, true, sizes));

        var item = new Item(most, "a \"b\" \\ \n", 0.25, Size.Small, least,
                List.of(new EventCreated(most), new EventMoved("a", "b"), new EventDeleted()),
                List.of(lamp.withPayment(new PaymentTransfer("DE1"))), Map.of("a b", most), Arrays.asList("n", null),
                json.readTree("{\"deep\":[1,\"2\",null,12345678901234567890]}"))
                .withClass("c").withOnSale(true).withStars(5).withTags(List.of("x")).withPayment(new PaymentCard("4242", 12));
        same(api.items().add(item), item);
        var taken = fails(NameTakenException.class, () -> api.items().add(item.withName("taken")));
        same(List.of(taken.status(), taken.fix()), List.of(409, "Choose another name."));
        var nameless = fails(ValidationFailedException.class, () -> api.items().add(item.withName("")));
        same(nameless.issues(), List.of(new Issue("body.name", "too_short", "must have at least 1 characters")));

        same(api.items().rename(seven, "new"), "7 is new");
        fails(ItemMissingException.class, () -> api.items().rename(none, "new"));
        api.items().delete(seven);
        fails(ItemMissingException.class, () -> api.items().delete(none));
        same(List.of(api.items().count(Size.Small), api.items().count(Size.ExtraLarge)), List.of(one, most));
        same(api.items().events(List.of(new EventMoved("a", "b"), new EventDeleted(), new EventDeleted())), Map.of("a>b", one, "deleted", BigInteger.TWO));
        same(Arrays.asList(api.items().nickname("ada"), api.items().nickname("nobody")), Arrays.asList("little ada", null));
        var any = json.readTree("{\"a\":[1.5,18446744073709551615]}");
        same(api.items().echo(any), any);

        same(api.files().read("a b/ü.txt"), "file a b/ü.txt");
        for (var path : List.of("..", "a/../b", "")) fails(IllegalArgumentException.class, () -> api.files().read(path));
        same(api.files().upload(new byte[] {0, -1, 10}), new byte[] {0, -1, 10});
        var whole = api.files().export();
        same(List.of(whole.status(), whole.headers().get("x-rows"), whole.text()), List.of(200, "1", "id,name\n"));
        same(api.files().moved().status(), 302);

        same(api.access().login(new Login("ada&co", "p w")), "ada&co:p w:false");
        same(old(api), "old");
        same(api.health().health(), "ok");
        same(Stream.of(AccessApi.class.getMethods()).anyMatch(method -> method.getName().equals("hidden")), false);

        var auths = List.of(Auth.bearer("s3cret"), Auth.basic("ada", "päss"), Auth.apiKey("s3cret"), Auth.cookies(Map.of("session", "s3cret")));
        var schemes = List.of("bearer", "basic", "api_key", "cookie");
        for (int i = 0; i < 4; i++) same(new Shop(base, auths.get(i)).access().me().scheme(), schemes.get(i));
        same(auths.toString().contains("s3cret"), false);
        same(fails(UnauthorizedException.class, () -> new Shop(base, Auth.NONE).access().me()).status(), 401);
        same(fails(ForbiddenException.class, () -> new Shop(base, auths.get(2)).items().add(item)).status(), 403);

        var hasty = new Shop(base, () -> Auth.NONE, Map.of(), Duration.ofMillis(100), Transport.of(java.net.http.HttpClient.newHttpClient()));
        fails(HttpTimeoutException.class, () -> hasty.access().slow());
        var stub = new Shop("http://stub/", () -> Auth.NONE, Map.of(), null,
                request -> new Response(502, Map.of(), (request.method() + " " + request.url()).getBytes(StandardCharsets.UTF_8)));
        var gateway = fails(ApiException.class, () -> old(stub));
        same(List.of(gateway.status(), gateway.code(), gateway.body()), List.of(502, "unknown", "GET http://stub/old"));
        System.out.println("java: every operation and every failure");
    }

    @SuppressWarnings("deprecation")
    static String old(Shop api) throws Exception {
        return api.access().old();
    }
}

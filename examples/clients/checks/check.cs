using System.Text.Json;
using System.Text.Json.Nodes;
using Shop;

static string Show<T>(T value) => JsonSerializer.Serialize(value);
static void Same<T>(T got, T want)
{
    if (Show(got) != Show(want)) throw new InvalidOperationException($"got {Show(got)}, want {Show(want)}");
}
static async Task<E> Fails<E>(Func<Task> call) where E : Exception
{
    try { await call(); }
    catch (E error) { return error; }
    throw new InvalidOperationException($"expected {typeof(E).Name}");
}

var url = Environment.GetEnvironmentVariable("BASE_URL")!;
Client With(Auth auth) => new(new ClientOptions { BaseUrl = url, Auth = auth });
var api = With(new Auth { Bearer = "s3cret" });

var lamp = await api.Items.GetAsync(ulong.MaxValue);
Same((object[])[lamp.Id, lamp.InStock, lamp.Name, lamp.Size, lamp.Price], [ulong.MaxValue, long.MinValue, "Lamp é", Size.ExtraLarge, 9.5]);
Same((lamp.Payment is PaymentCash, lamp.Events.Single() is EventDeleted, lamp.Notes[0] is null, lamp.Notes[1], lamp.Class).ToString(), (true, true, true, "x", "a").ToString());
var missing = await Fails<ItemMissingException>(() => api.Items.GetAsync(0));
Same((missing.Status, missing.Code, missing.Message).ToString(), (404, "item_missing", "There is no item with this id.").ToString());
Same((await Fails<ShopClosedException>(() => api.Items.GetAsync(1))).Status, 503);

Same(await api.Items.ListAsync("acme"), ["0", "-", "", "acme", "-"]);
Same(await api.Items.ListAsync("acme", limit: 5, size: Size.Small, tags: ["a&b", "c d"], sid: "s1"), ["5", "small", "a&b+c d", "acme", "s1"]);
var invalid = await Fails<ValidationFailedException>(() => api.Items.ListAsync("acme", limit: 500));
Same((invalid.Status, invalid.Issues[0].Path).ToString(), (400, "query.limit").ToString());

Same(await api.Items.LabelsAsync(), ["", "", ""]);
Same(await api.Items.LabelsAsync(labels: ["a b"], ranks: [7], tags: ["x,y"]), ["a b", "7", "x,y"]);
Same(await api.Items.LabelsAsync(labels: ["a", "b&c", "d=e"], ranks: [1, 2, 3], tags: ["x", "y", "z"]), ["a|b&c|d=e", "1|2|3", "x|y|z"]);
foreach (var odd in (string[])["a,b", "", " "]) await Fails<ArgumentException>(() => api.Items.LabelsAsync(labels: ["ok", odd]));

Same(await api.Items.SearchAsync("é+ä&="), new Search { Q = "é+ä&=", Limit = 20, Sizes = [] });
Same(await api.Items.SearchAsync("5", limit: 7, after: ulong.MaxValue, exact: true, sizes: [Size.Small, Size.ExtraLarge]),
    new Search { Q = "5", Limit = 7, After = ulong.MaxValue, Exact = true, Sizes = [Size.Small, Size.ExtraLarge] });

var item = new Item
{
    Id = ulong.MaxValue, Name = "a \"b\" <\\> \n", Price = 0.25, Size = Size.Small, InStock = long.MinValue, Class = "c", OnSale = true, Stars = 5, Tags = ["x"],
    Payment = new PaymentCard { Number = "4242", Month = 12 },
    Events = [new EventCreated { Id = ulong.MaxValue }, new EventMoved { From = "a", To = "b" }, new EventDeleted()],
    Parts = [lamp with { Payment = new PaymentTransfer { Iban = "DE1" } }],
    Counts = new() { ["a b"] = ulong.MaxValue }, Notes = ["n", null], Extra = JsonNode.Parse("""{"deep":[1,"2",null,12345678901234567890]}"""),
};
var back = await api.Items.AddAsync(item);
Same(back, item);
Same(back.Events[0] is EventCreated { Id: ulong.MaxValue } && back.Payment is PaymentCard { Month: 12 }, true);
var taken = await Fails<NameTakenException>(() => api.Items.AddAsync(item with { Name = "taken" }));
Same((taken.Status, taken.Fix).ToString(), (409, "Choose another name.").ToString());
var nameless = await Fails<ValidationFailedException>(() => api.Items.AddAsync(item with { Name = "" }));
Same(nameless.Issues, [new Issue("body.name", "too_short", "must have at least 1 characters")]);

Same(await api.Items.RenameAsync(7, "new"), "7 is new");
await Fails<ItemMissingException>(() => api.Items.RenameAsync(0, "new"));
await api.Items.DeleteAsync(7);
await Fails<ItemMissingException>(() => api.Items.DeleteAsync(0));
Same((ulong[])[await api.Items.CountAsync(Size.Small), await api.Items.CountAsync(Size.ExtraLarge)], [1, ulong.MaxValue]);
Same(await api.Items.EventsAsync([new EventMoved { From = "a", To = "b" }, new EventDeleted(), new EventDeleted()]), new() { ["a>b"] = 1, ["deleted"] = 2 });
Same((string?[])[await api.Items.NicknameAsync("ada"), await api.Items.NicknameAsync("nobody")], ["little ada", null]);
Same(await api.Items.EchoAsync(JsonNode.Parse("""{"a":[1.5,18446744073709551615]}""")), JsonNode.Parse("""{"a":[1.5,18446744073709551615]}"""));

Same(await api.Files.ReadAsync("a b/ü.txt"), "file a b/ü.txt");
foreach (var path in (string[])["..", "a/../b", ""]) await Fails<ArgumentException>(() => api.Files.ReadAsync(path));
Same(await api.Files.UploadAsync([0, 255, 10]), [0, 255, 10]);
using var whole = await api.Files.ExportAsync();
Same(((int)whole.StatusCode, whole.Headers.GetValues("X-Rows").Single(), await whole.Content.ReadAsStringAsync()).ToString(), (200, "1", "id,name\n").ToString());
using var moved = await api.Files.MovedAsync();
Same((int)moved.StatusCode, 302);

Same(await api.Access.LoginAsync(new Login { User = "ada&co", Password = "p w" }), "ada&co:p w:false");
#pragma warning disable CS0612, CS0618
Same(await api.Access.OldAsync(), "old");
Same(await api.Health.HealthAsync(), "ok");
Same(typeof(AccessApi).GetMethod("HiddenAsync") is null, true);

Auth[] auths = [new() { Bearer = "s3cret" }, new() { Basic = ("ada", "päss") }, new() { ApiKey = "s3cret" }, new() { Cookies = new Dictionary<string, string> { ["session"] = "s3cret" } }];
var schemes = new List<string>();
foreach (var auth in auths) schemes.Add((await With(auth).Access.MeAsync()).Scheme);
Same(schemes, ["bearer", "basic", "api_key", "cookie"]);
Same((await new Client(new ClientOptions { BaseUrl = url, AuthProvider = _ => Task.FromResult(auths[0]) }).Access.MeAsync()).Name, "ada");
Same((await Fails<UnauthorizedException>(() => With(new Auth()).Access.MeAsync())).Status, 401);
Same((await Fails<ForbiddenException>(() => With(auths[2]).Items.AddAsync(item))).Status, 403);

using var soon = new CancellationTokenSource(100);
await Fails<OperationCanceledException>(() => api.Access.SlowAsync(soon.Token));
var stub = new Client(new ClientOptions { BaseUrl = "http://stub/", Http = new HttpClient(new Stub()) });
var gateway = await Fails<ApiException>(() => stub.Access.OldAsync());
Same((gateway.Status, gateway.Code, gateway.Body).ToString(), (502, "unknown", "GET http://stub/old").ToString());
Console.WriteLine("csharp: every operation and every failure");

sealed class Stub : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel) =>
        Task.FromResult(new HttpResponseMessage((System.Net.HttpStatusCode)502) { Content = new StringContent($"{request.Method} {request.RequestUri}") });
}

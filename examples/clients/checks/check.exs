alias Shop.{AccessApi, Auth, Client, Error, FilesApi, HealthApi, Item, ItemsApi, Login, Search}
alias Shop.{EventCreated, EventDeleted, EventMoved, PaymentCard, PaymentCash, PaymentTransfer}

defmodule Check do
  def same(got, want), do: got == want || raise("got #{inspect(got)}, want #{inspect(want)}")

  def fails(code, {:error, %Error{code: code} = error}), do: error
  def fails(code, other), do: raise("expected #{inspect(code)}, got #{inspect(other)}")

  def refuses(call) do
    call.()
    raise "expected an ArgumentError"
  rescue
    error in ArgumentError -> error
  end
end

defmodule Run do
  import Check

  def main do
    base = System.fetch_env!("BASE_URL")
    api = %Client{base_url: base, auth: %Auth{bearer: "s3cret"}}
    most = 2 ** 64 - 1
    least = -(2 ** 63)

    {:ok, lamp} = ItemsApi.get(api, most)
    same({lamp.id, lamp.in_stock, lamp.name, lamp.size, lamp.price}, {most, least, "Lamp é", :extra_large, 9.5})
    same({lamp.payment, lamp.events, lamp.notes, lamp.class}, {%PaymentCash{}, [%EventDeleted{}], [nil, "x"], "a"})
    missing = fails(:item_missing, ItemsApi.get(api, 0))
    same({missing.status, missing.message}, {404, "There is no item with this id."})
    same(fails(:shop_closed, ItemsApi.get(api, 1)).status, 503)

    same(ItemsApi.list(api, "acme"), {:ok, ["0", "-", "", "acme", "-"]})
    same(ItemsApi.list(api, "acme", limit: 5, size: :small, tags: ["a&b", "c d"], sid: "s1"), {:ok, ["5", "small", "a&b+c d", "acme", "s1"]})
    invalid = fails(:validation_failed, ItemsApi.list(api, "acme", limit: 500))
    same({invalid.status, hd(invalid.issues).path}, {400, "query.limit"})
    refuses(fn -> ItemsApi.list(api, "acme", limits: 5) end)

    same(ItemsApi.labels(api), {:ok, ["", "", ""]})
    same(ItemsApi.labels(api, labels: ["a b"], ranks: [7], tags: ["x,y"]), {:ok, ["a b", "7", "x,y"]})
    same(ItemsApi.labels(api, labels: ["a", "b&c", "d=e"], ranks: [1, 2, 3], tags: ["x", "y", "z"]), {:ok, ["a|b&c|d=e", "1|2|3", "x|y|z"]})
    for item <- ["a,b", "", " "], do: refuses(fn -> ItemsApi.labels(api, labels: ["ok", item]) end)

    same(ItemsApi.search(api, "é+ä&="), {:ok, %Search{q: "é+ä&=", limit: 20, sizes: []}})
    search = [limit: 7, after_: most, exact: true, sizes: [:small, :extra_large]]
    same(ItemsApi.search(api, "5", search), {:ok, struct!(%Search{q: "5"}, search)})

    item = %Item{
      id: most, name: "a \"b\" \\ \n \#{x}", price: 0.25, size: :small, in_stock: least, class: "c", on_sale: true, stars: 5, tags: ["x"],
      payment: %PaymentCard{number: "4242", month: 12},
      events: [%EventCreated{id: most}, %EventMoved{from: "a", to: "b"}, %EventDeleted{}],
      parts: [%{lamp | payment: %PaymentTransfer{iban: "DE1"}}],
      counts: %{"a b" => most}, notes: ["n", nil], extra: %{"deep" => [1, "2", nil, 12_345_678_901_234_567_890]}
    }

    same(ItemsApi.add(api, item), {:ok, item})
    taken = fails(:name_taken, ItemsApi.add(api, %{item | name: "taken"}))
    same({taken.status, taken.fix}, {409, "Choose another name."})
    nameless = fails(:validation_failed, ItemsApi.add(api, %{item | name: ""}))
    same(nameless.issues, [%Shop.Issue{path: "body.name", code: "too_short", message: "must have at least 1 characters"}])

    same(ItemsApi.rename(api, 7, "new"), {:ok, "7 is new"})
    fails(:item_missing, ItemsApi.rename(api, 0, "new"))
    same(ItemsApi.delete(api, 7), :ok)
    fails(:item_missing, ItemsApi.delete(api, 0))
    same({ItemsApi.count(api, :small), ItemsApi.count(api, :extra_large)}, {{:ok, 1}, {:ok, most}})
    same(ItemsApi.events(api, [%EventMoved{from: "a", to: "b"}, %EventDeleted{}, %EventDeleted{}]), {:ok, %{"a>b" => 1, "deleted" => 2}})
    same({ItemsApi.nickname(api, "ada"), ItemsApi.nickname(api, "nobody")}, {{:ok, "little ada"}, {:ok, nil}})
    same(ItemsApi.echo(api, %{"a" => [1.5, most]}), {:ok, %{"a" => [1.5, most]}})

    same(FilesApi.read(api, "a b/ü.txt"), {:ok, "file a b/ü.txt"})
    for path <- ["..", "a/../b", ""], do: refuses(fn -> FilesApi.read(api, path) end)
    same(FilesApi.upload(api, <<0, 255, 10>>), {:ok, <<0, 255, 10>>})
    {:ok, whole} = FilesApi.export(api)
    same({whole.status, List.keyfind(whole.headers, "x-rows", 0), whole.body}, {200, {"x-rows", "1"}, "id,name\n"})
    {:ok, moved} = FilesApi.moved(api)
    same(moved.status, 302)

    same(AccessApi.login(api, %Login{user: "ada&co", password: "p w"}), {:ok, "ada&co:p w:false"})
    same(AccessApi.old(api), {:ok, "old"})
    same(HealthApi.health(api), {:ok, "ok"})
    same(function_exported?(AccessApi, :hidden, 1), false)

    auths = [%Auth{bearer: "s3cret"}, %Auth{basic: {"ada", "päss"}}, %Auth{api_key: "s3cret"}, %Auth{cookies: %{"session" => "s3cret"}}]
    schemes = for auth <- auths, {:ok, me} = AccessApi.me(%Client{base_url: base, auth: auth}), do: me.scheme
    same(schemes, ["bearer", "basic", "api_key", "cookie"])
    {:ok, me} = AccessApi.me(%Client{base_url: base, auth: fn -> hd(auths) end})
    same(me.name, "ada")
    same(inspect(auths) =~ "s3cret", false)
    same(fails(:unauthorized, AccessApi.me(%Client{base_url: base})).status, 401)
    same(fails(:forbidden, ItemsApi.add(%Client{base_url: base, auth: Enum.at(auths, 2)}, item)).status, 403)

    same(fails(:transport, AccessApi.slow(%Client{base_url: base, timeout: 100})).reason, :timeout)
    stub = %Client{base_url: "http://stub/", transport: &{:ok, %Shop.Response{status: 502, headers: [], body: "#{&1.method} #{&1.url}"}}}
    gateway = fails("unknown", AccessApi.old(stub))
    same({gateway.status, gateway.body}, {502, "GET http://stub/old"})
    IO.puts("elixir: every operation and every failure")
  end
end

Run.main()

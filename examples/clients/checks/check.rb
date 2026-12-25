# frozen_string_literal: true

require_relative "shop"

def same(got, want) = got == want || abort("#{caller(1..1).first}: got #{got.inspect}, want #{want.inspect}")

def fails(kind)
  yield
rescue kind => e
  e
else
  abort("#{caller(1..1).first}: expected #{kind}")
end

S = Shop
base = ENV.fetch("BASE_URL")
api = S::Client.new(base, auth: S::Auth.new(bearer: "s3cret"))
MAX = (2**64) - 1
MIN = -(2**63)

lamp = api.items.get(MAX)
same [lamp.id, lamp.in_stock, lamp.name, lamp.size, lamp.price], [MAX, MIN, "Lamp é", S::Size::EXTRA_LARGE, 9.5]
same [lamp.payment, lamp.events, lamp.notes, lamp.class_], [S::PaymentCash.new, [S::EventDeleted.new], [nil, "x"], "a"]
missing = fails(S::ItemMissingError) { api.items.get(0) }
same [missing.status, missing.code, missing.message], [404, "item_missing", "There is no item with this id."]
same fails(S::ShopClosedError) { api.items.get(1) }.status, 503

same api.items.list("acme"), ["0", "-", "", "acme", "-"]
same api.items.list("acme", limit: 5, size: S::Size::SMALL, tags: ["a&b", "c d"], sid: "s1"), ["5", "small", "a&b+c d", "acme", "s1"]
invalid = fails(S::ValidationFailedError) { api.items.list("acme", limit: 500) }
same [invalid.status, invalid.issues[0].path], [400, "query.limit"]

same api.items.labels, ["", "", ""]
same api.items.labels(labels: ["a b"], ranks: [7], tags: ["x,y"]), ["a b", "7", "x,y"]
same api.items.labels(labels: ["a", "b&c", "d=e"], ranks: [1, 2, 3], tags: %w[x y z]), ["a|b&c|d=e", "1|2|3", "x|y|z"]
["a,b", "", " "].each { |item| fails(ArgumentError) { api.items.labels(labels: ["ok", item]) } }

same api.items.search("é+ä&="), S::Search.new(q: "é+ä&=", limit: 20, sizes: [])
sizes = [S::Size::SMALL, S::Size::EXTRA_LARGE]
same api.items.search("5", limit: 7, after: MAX, exact: true, sizes:), S::Search.new(q: "5", limit: 7, after: MAX, exact: true, sizes:)

item = S::Item.new(
  id: MAX, name: "a \"b\" \\ \n \#{x}", price: 0.25, size: S::Size::SMALL, in_stock: MIN, class_: "c", on_sale: true, stars: 5, tags: ["x"],
  payment: S::PaymentCard.new(number: "4242", month: 12),
  events: [S::EventCreated.new(id: MAX), S::EventMoved.new(from: "a", to: "b"), S::EventDeleted.new],
  parts: [lamp.with(payment: S::PaymentTransfer.new(iban: "DE1"))],
  counts: { "a b" => MAX }, notes: ["n", nil], extra: { "deep" => [1, "2", nil, 12_345_678_901_234_567_890] },
)
same api.items.add(item), item
taken = fails(S::NameTakenError) { api.items.add(item.with(name: "taken")) }
same [taken.status, taken.fix], [409, "Choose another name."]
nameless = fails(S::ValidationFailedError) { api.items.add(item.with(name: "")) }
same nameless.issues, [S::Issue.new(path: "body.name", code: "too_short", message: "must have at least 1 characters")]

same api.items.rename(7, "new"), "7 is new"
fails(S::ItemMissingError) { api.items.rename(0, "new") }
same api.items.delete(7), nil
fails(S::ItemMissingError) { api.items.delete(0) }
same [api.items.count(S::Size::SMALL), api.items.count(S::Size::EXTRA_LARGE)], [1, MAX]
same api.items.events([S::EventMoved.new(from: "a", to: "b"), S::EventDeleted.new, S::EventDeleted.new]), { "a>b" => 1, "deleted" => 2 }
same [api.items.nickname("ada"), api.items.nickname("nobody")], ["little ada", nil]
same api.items.echo({ "a" => [1.5, MAX] }), { "a" => [1.5, MAX] }

same api.files.read("a b/ü.txt"), "file a b/ü.txt"
["..", "a/../b", "", "a/"].each { |path| fails(ArgumentError) { api.files.read(path) } }
same api.files.upload([0, 255, 10].pack("C*")), [0, 255, 10].pack("C*")
whole = api.files.export
same [whole.status, whole.headers["x-rows"], whole.body], [200, "1", "id,name\n"]
same api.files.moved.status, 302

same api.access.login(S::Login.new(user: "ada&co", password: "p w")), "ada&co:p w:false"
same api.access.old, "old"
same api.health.health, "ok"
same api.access.respond_to?(:hidden), false

auths = [S::Auth.new(bearer: "s3cret"), S::Auth.new(basic: %w[ada päss]), S::Auth.new(api_key: "s3cret"), S::Auth.new(cookies: { "session" => "s3cret" })]
same auths.map { |auth| S::Client.new(base, auth:).access.me.scheme }, %w[bearer basic api_key cookie]
same S::Client.new(base, auth: -> { auths[0] }).access.me.name, "ada"
same auths.inspect.include?("s3cret"), false
same fails(S::UnauthorizedError) { S::Client.new(base).access.me }.status, 401
same fails(S::ForbiddenError) { S::Client.new(base, auth: auths[2]).items.add(item) }.status, 403

fails(Net::ReadTimeout) { S::Client.new(base, timeout: 0.1).access.slow }
stub = S::Client.new("http://stub/", transport: ->(r) { S::Response.new(status: 502, headers: {}, body: "#{r.method} #{r.url}") })
gateway = fails(S::ApiError) { stub.access.old }
same [gateway.status, gateway.code, gateway.body], [502, "unknown", "GET http://stub/old"]
puts "ruby: every operation and every failure"

import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

struct Wrong: Error, CustomStringConvertible { let description: String }

func same<T: Equatable>(_ got: T, _ want: T, line: Int = #line) throws {
    if got != want { throw Wrong(description: "line \(line): got \(got), want \(want)") }
}

func fails(_ code: APIError.Code, line: Int = #line, _ call: () async throws -> some Any) async throws -> APIError {
    do {
        _ = try await call()
    } catch let error as APIError where error.code == code {
        return error
    }
    throw Wrong(description: "line \(line): expected \(code)")
}

struct Stub: Transport {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let text = "\(request.httpMethod ?? "") \(request.url?.absoluteString ?? "")"
        return (Data(text.utf8), HTTPURLResponse(url: request.url!, statusCode: 502, httpVersion: nil, headerFields: nil)!)
    }
}

@main struct Check {
    static func main() async throws {
        let base = ProcessInfo.processInfo.environment["BASE_URL"]!
        let bearer = Auth(bearer: "s3cret")
        let api = Client(baseURL: base) { bearer }
        let most = UInt64.max
        let least = Int64.min

        let lamp = try await api.items.get(id: most)
        try same([String(lamp.id), String(lamp.inStock), lamp.name, lamp.size.rawValue, String(lamp.price)], [String(most), String(least), "Lamp é", "extra-large", "9.5"])
        try same(lamp.payment, .cash)
        try same(lamp.events, [.deleted])
        try same(lamp.notes, [nil, "x"])
        try same(lamp.class_, "a")
        let missing = try await fails(.itemMissing) { try await api.items.get(id: 0) }
        try same(missing.status, 404)
        try same(missing.message, "There is no item with this id.")
        try same(try await fails(.shopClosed) { try await api.items.get(id: 1) }.status, 503)

        try same(try await api.items.list(tenant: "acme"), ["0", "-", "", "acme", "-"])
        try same(try await api.items.list(tenant: "acme", limit: 5, size: .small, tags: ["a&b", "c d"], sid: "s1"), ["5", "small", "a&b+c d", "acme", "s1"])
        let invalid = try await fails(.validationFailed) { try await api.items.list(tenant: "acme", limit: 500) }
        try same(invalid.issues[0].path, "query.limit")

        try same(try await api.items.labels(), ["", "", ""])
        try same(try await api.items.labels(labels: ["a b"], ranks: [7], tags: ["x,y"]), ["a b", "7", "x,y"])
        try same(try await api.items.labels(labels: ["a", "b&c", "d=e"], ranks: [1, 2, 3], tags: ["x", "y", "z"]), ["a|b&c|d=e", "1|2|3", "x|y|z"])
        for item in ["a,b", "", " "] {
            do {
                _ = try await api.items.labels(labels: ["ok", item])
                throw Wrong(description: "sent \(item)")
            } catch is ClientError {}
        }

        try same(try await api.items.search(q: "é+ä&="), Search(q: "é+ä&=", limit: 20, sizes: []))
        let sizes: [Size] = [.small, .extraLarge]
        try same(try await api.items.search(q: "5", limit: 7, after: most, exact: true, sizes: sizes), Search(q: "5", limit: 7, after: most, exact: true, sizes: sizes))

        var part = lamp
        part.payment = .transfer(PaymentTransfer(iban: "DE1"))
        let item = Item(
            id: most, name: "a \"b\" \\ \n", price: 0.25, size: .small, inStock: least,
            events: [.created(EventCreated(id: most)), .moved(EventMoved(from: "a", to: "b")), .deleted], parts: [part], counts: ["a b": most], notes: ["n", nil],
            extra: .object(["deep": .array([.int(1), .string("2"), .null, .uint(12_345_678_901_234_567_890)])]),
            class_: "c", onSale: true, stars: 5, tags: ["x"], payment: .card(PaymentCard(number: "4242", month: 12)))
        try same(try await api.items.add(body: item), item)
        var other = item
        other.name = "taken"
        let named = other
        let taken = try await fails(.nameTaken) { try await api.items.add(body: named) }
        try same(taken.status, 409)
        try same(taken.fix, "Choose another name.")
        other.name = ""
        let empty = other
        let nameless = try await fails(.validationFailed) { try await api.items.add(body: empty) }
        try same(nameless.issues, [Issue(path: "body.name", code: "too_short", message: "must have at least 1 characters")])

        try same(try await api.items.rename(id: 7, body: "new"), "7 is new")
        _ = try await fails(.itemMissing) { try await api.items.rename(id: 0, body: "new") }
        try await api.items.delete(id: 7)
        _ = try await fails(.itemMissing) { try await api.items.delete(id: 0) }
        try same(try await api.items.count(size: .small), 1)
        try same(try await api.items.count(size: .extraLarge), most)
        try same(try await api.items.events(body: [.moved(EventMoved(from: "a", to: "b")), .deleted, .deleted]), ["a>b": 1, "deleted": 2])
        try same(try await api.items.nickname(of: "ada"), "little ada")
        try same(try await api.items.nickname(of: "nobody"), nil)
        let any = JSONValue.object(["a": .array([.double(1.5), .uint(most)])])
        try same(try await api.items.echo(body: any), any)

        try same(try await api.files.read(path: "a b/ü.txt"), "file a b/ü.txt")
        for path in ["..", "a/../b", ""] {
            do {
                _ = try await api.files.read(path: path)
                throw Wrong(description: "sent \(path)")
            } catch ClientError.argument {}
        }
        try same(try await api.files.upload(body: Data([0, 255, 10])), Data([0, 255, 10]))
        let (whole, answer) = try await api.files.export()
        try same(String(decoding: whole, as: UTF8.self), "id,name\n")
        try same(answer.value(forHTTPHeaderField: "X-Rows"), "1")
        try same(try await api.files.moved().1.statusCode, 302)

        try same(try await api.access.login(body: Login(user: "ada&co", password: "p w")), "ada&co:p w:false")
        try same(try await api.health.health(), "ok")

        let auths = [bearer, Auth(basic: ("ada", "päss")), Auth(apiKey: "s3cret"), Auth(cookies: ["session": "s3cret"])]
        for (auth, scheme) in zip(auths, ["bearer", "basic", "api_key", "cookie"]) {
            try same(try await Client(baseURL: base) { auth }.access.me().scheme, scheme)
        }
        try same("\(auths)".contains("s3cret"), false)
        try same(try await fails(.unauthorized) { try await Client(baseURL: base).access.me() }.status, 401)
        try same(try await fails(.forbidden) { try await Client(baseURL: base) { auths[2] }.items.add(body: item) }.status, 403)

        do {
            _ = try await Client(baseURL: base, timeout: 0.2).access.slow()
            throw Wrong(description: "slow answered")
        } catch let error as URLError { try same(error.code, .timedOut) }
        let gateway = try await fails(.unknown("unknown")) { try await Client(baseURL: "http://stub/", transport: Stub()).access.old() }
        try same(gateway.status, 502)
        try same(String(decoding: gateway.body, as: UTF8.self), "GET http://stub/old")
        try same(try await Old.old(api), "old")
        print("swift: every operation and every failure")
    }
}

enum Old {
    @available(*, deprecated) static func old(_ api: Client) async throws -> String { try await api.access.old() }
}

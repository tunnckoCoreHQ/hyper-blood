import os
from collections.abc import Callable
from dataclasses import replace
from typing import Any

import shop as s

base = os.environ["BASE_URL"]
api = s.Client(base, auth=s.Auth(bearer="s3cret"))
MAX = 2**64 - 1
MIN = -(2**63)


def same(got: object, want: object) -> None:
    if got != want:
        raise SystemExit(f"got {got!r}, want {want!r}")


def fails[E: Exception](kind: type[E], call: Callable[[], Any]) -> E:
    try:
        call()
    except kind as error:
        return error
    raise SystemExit(f"expected {kind.__name__}")


lamp = api.items.get(MAX)
same((lamp.id, lamp.in_stock, lamp.name, lamp.size, lamp.price), (MAX, MIN, "Lamp é", s.Size.EXTRA_LARGE, 9.5))
same((lamp.payment, lamp.events, lamp.notes, lamp.class_), (s.PaymentCash(), [s.EventDeleted()], [None, "x"], "a"))
missing = fails(s.ItemMissingError, lambda: api.items.get(0))
same((missing.status, missing.code, missing.message), (404, "item_missing", "There is no item with this id."))
same(fails(s.ShopClosedError, lambda: api.items.get(1)).status, 503)

same(api.items.list("acme"), ["0", "-", "", "acme", "-"])
same(api.items.list("acme", limit=5, size=s.Size.SMALL, tags=["a&b", "c d"], sid="s1"), ["5", "small", "a&b+c d", "acme", "s1"])
invalid = fails(s.ValidationFailedError, lambda: api.items.list("acme", limit=500))
same((invalid.status, invalid.issues[0].path), (400, "query.limit"))

same(api.items.labels(), ["", "", ""])
same(api.items.labels(labels=["a b"], ranks=[7], tags=["x,y"]), ["a b", "7", "x,y"])
same(api.items.labels(labels=["a", "b&c", "d=e"], ranks=[1, 2, 3], tags=["x", "y", "z"]), ["a|b&c|d=e", "1|2|3", "x|y|z"])
for odd in ("a,b", "", " "):
    fails(ValueError, lambda: api.items.labels(labels=["ok", odd]))

same(api.items.search("é+ä&="), s.Search(q="é+ä&=", limit=20, sizes=[]))
wanted = s.Search(q="5", limit=7, after=MAX, exact=True, sizes=[s.Size.SMALL, s.Size.EXTRA_LARGE])
same(api.items.search("5", limit=7, after=MAX, exact=True, sizes=[s.Size.SMALL, s.Size.EXTRA_LARGE]), wanted)

item = s.Item(
    id=MAX, name='a "b" \\ \n', price=0.25, size=s.Size.SMALL, in_stock=MIN, class_="c", on_sale=True, stars=5, tags=["x"],
    payment=s.PaymentCard(number="4242", month=12),
    events=[s.EventCreated(id=MAX), s.EventMoved(from_="a", to="b"), s.EventDeleted()],
    parts=[replace(lamp, payment=s.PaymentTransfer(iban="DE1"))],
    counts={"a b": MAX}, notes=["n", None], extra={"deep": [1, "2", None, 12345678901234567890]},
)
same(api.items.add(item), item)
taken = fails(s.NameTakenError, lambda: api.items.add(replace(item, name="taken")))
same((taken.status, taken.fix), (409, "Choose another name."))
nameless = fails(s.ValidationFailedError, lambda: api.items.add(replace(item, name="")))
same(nameless.issues, [s.Issue("body.name", "too_short", "must have at least 1 characters")])

same(api.items.rename(7, "new"), "7 is new")
fails(s.ItemMissingError, lambda: api.items.rename(0, "new"))
api.items.delete(7)
fails(s.ItemMissingError, lambda: api.items.delete(0))
same((api.items.count(s.Size.SMALL), api.items.count(s.Size.EXTRA_LARGE)), (1, MAX))
same(api.items.events([s.EventMoved(from_="a", to="b"), s.EventDeleted(), s.EventDeleted()]), {"a>b": 1, "deleted": 2})
same((api.items.nickname("ada"), api.items.nickname("nobody")), ("little ada", None))
same(api.items.echo({"a": [1.5, MAX]}), {"a": [1.5, MAX]})

same(api.files.read("a b/ü.txt"), "file a b/ü.txt")
for path in ("..", "a/../b", ""):
    fails(ValueError, lambda: api.files.read(path))
same(api.files.upload(bytes([0, 255, 10])), bytes([0, 255, 10]))
whole = api.files.export()
same((whole.status, whole.headers["x-rows"], whole.body), (200, "1", b"id,name\n"))
same(api.files.moved().status, 302)

same(api.access.login(s.Login(user="ada&co", password="p w")), "ada&co:p w:False".replace("False", "false"))
same(api.access.old(), "old")
same(api.health.health(), "ok")
same(hasattr(api.access, "hidden"), False)

auths = [s.Auth(bearer="s3cret"), s.Auth(basic=("ada", "päss")), s.Auth(api_key="s3cret"), s.Auth(cookies={"session": "s3cret"})]
same([s.Client(base, auth=a).access.me().scheme for a in auths], ["bearer", "basic", "api_key", "cookie"])
same(s.Client(base, auth=lambda: auths[0]).access.me().name, "ada")
same("s3cret" in repr(auths), False)
same(fails(s.UnauthorizedError, lambda: s.Client(base).access.me()).status, 401)
same(fails(s.ForbiddenError, lambda: s.Client(base, auth=auths[2]).items.add(item)).status, 403)

fails(TimeoutError, lambda: s.Client(base, timeout=0.1).access.slow())
stub = s.Client("http://stub/", transport=lambda r: s.Response(502, {}, f"{r.method} {r.url}".encode()))
gateway = fails(s.ApiError, stub.access.old)
same((gateway.status, gateway.code, gateway.body), (502, "unknown", b"GET http://stub/old"))
print("python: every operation and every failure")

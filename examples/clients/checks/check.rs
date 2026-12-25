use serde_json::json;
use shop::*;
use std::collections::BTreeMap;
use std::time::Duration;

fn fails<T: std::fmt::Debug>(code: Code, result: Result<T, Error>) -> ApiError {
    match result {
        Err(Error::Api(error)) if error.code == code => *error,
        other => panic!("expected {code:?}, got {other:?}"),
    }
}

struct Stub;

impl Transport for Stub {
    fn send(&self, request: http::Request<Vec<u8>>) -> Result<http::Response<Vec<u8>>, BaseError> {
        let body = format!("{} {}", request.method(), request.uri()).into_bytes();
        Ok(http::Response::builder().status(502).body(body)?)
    }
}

fn main() -> Result<(), Error> {
    let base = std::env::var("BASE_URL").expect("BASE_URL");
    let bearer = Auth { bearer: Some("s3cret".into()), ..Auth::default() };
    let api = Client::new(&base, bearer.clone());

    let lamp = api.items().get(u64::MAX)?;
    assert_eq!((lamp.id, lamp.in_stock, lamp.name.as_str(), lamp.size, lamp.price), (u64::MAX, i64::MIN, "Lamp é", Size::ExtraLarge, 9.5));
    assert_eq!((&lamp.payment, &lamp.events, &lamp.notes), (&Some(Payment::Cash), &vec![Event::Deleted], &vec![None, Some("x".to_string())]));
    assert_eq!(lamp.class.as_deref(), Some("a"));
    let missing = fails(Code::ItemMissing, api.items().get(0));
    assert_eq!((missing.status, missing.message.as_str()), (404, "There is no item with this id."));
    assert_eq!(fails(Code::ShopClosed, api.items().get(1)).status, 503);

    assert_eq!(api.items().list("acme", &Default::default())?, ["0", "-", "", "acme", "-"]);
    let options = ItemsListOptions { limit: Some(5), size: Some(Size::Small), tags: Some(vec!["a&b".into(), "c d".into()]), sid: Some("s1".into()) };
    assert_eq!(api.items().list("acme", &options)?, ["5", "small", "a&b+c d", "acme", "s1"]);
    let invalid = fails(Code::ValidationFailed, api.items().list("acme", &ItemsListOptions { limit: Some(500), ..Default::default() }));
    assert_eq!((invalid.status, invalid.issues[0].path.as_str()), (400, "query.limit"));

    assert_eq!(api.items().labels(&Default::default())?, ["", "", ""]);
    let one = ItemsLabelsOptions { labels: Some(vec!["a b".into()]), ranks: Some(vec![7]), tags: Some(vec!["x,y".into()]) };
    assert_eq!(api.items().labels(&one)?, ["a b", "7", "x,y"]);
    let words = |all: [&str; 3]| Some(all.map(String::from).to_vec());
    let three = ItemsLabelsOptions { labels: words(["a", "b&c", "d=e"]), ranks: Some(vec![1, 2, 3]), tags: words(["x", "y", "z"]) };
    assert_eq!(api.items().labels(&three)?, ["a|b&c|d=e", "1|2|3", "x|y|z"]);
    for item in ["a,b", "", " "] {
        let options = ItemsLabelsOptions { labels: Some(vec!["ok".into(), item.into()]), ..Default::default() };
        assert!(matches!(api.items().labels(&options), Err(Error::Argument(_))));
    }

    let plain = Search { q: "é+ä&=".into(), limit: Some(20), after: None, exact: None, sizes: Some(vec![]) };
    assert_eq!(api.items().search("é+ä&=", &Default::default())?, plain);
    let sizes = Some(vec![Size::Small, Size::ExtraLarge]);
    let full = ItemsSearchOptions { limit: Some(7), after: Some(u64::MAX), exact: Some(true), sizes: sizes.clone() };
    assert_eq!(api.items().search("5", &full)?, Search { q: "5".into(), limit: Some(7), after: Some(u64::MAX), exact: Some(true), sizes });

    let item = Item {
        id: u64::MAX,
        name: "a \"b\" \\ \n".into(),
        price: 0.25,
        size: Size::Small,
        in_stock: i64::MIN,
        class: Some("c".into()),
        on_sale: Some(true),
        stars: Some(5),
        tags: Some(vec!["x".into()]),
        payment: Some(Payment::Card { number: "4242".into(), month: 12 }),
        events: vec![Event::Created { id: u64::MAX }, Event::Moved { from: "a".into(), to: "b".into() }, Event::Deleted],
        parts: vec![Item { payment: Some(Payment::Transfer { iban: "DE1".into(), note: None }), ..lamp }],
        counts: BTreeMap::from([("a b".into(), u64::MAX)]),
        notes: vec![Some("n".into()), None],
        extra: json!({ "deep": [1, "2", null, 12345678901234567890u64] }),
    };
    assert_eq!(api.items().add(&item)?, item);
    let taken = fails(Code::NameTaken, api.items().add(&Item { name: "taken".into(), ..item.clone() }));
    assert_eq!((taken.status, taken.fix.as_deref()), (409, Some("Choose another name.")));
    let nameless = fails(Code::ValidationFailed, api.items().add(&Item { name: String::new(), ..item.clone() }));
    assert_eq!(nameless.issues, [Issue { path: "body.name".into(), code: "too_short".into(), message: "must have at least 1 characters".into() }]);

    assert_eq!(api.items().rename(7, "new")?, "7 is new");
    fails(Code::ItemMissing, api.items().rename(0, "new"));
    api.items().delete(7)?;
    fails(Code::ItemMissing, api.items().delete(0));
    assert_eq!((api.items().count(Size::Small)?, api.items().count(Size::ExtraLarge)?), (1, u64::MAX));
    let events = [Event::Moved { from: "a".into(), to: "b".into() }, Event::Deleted, Event::Deleted];
    assert_eq!(api.items().events(&events)?, BTreeMap::from([("a>b".into(), 1), ("deleted".into(), 2)]));
    assert_eq!((api.items().nickname("ada")?, api.items().nickname("nobody")?), (Some("little ada".into()), None));
    assert_eq!(api.items().echo(&json!({ "a": [1.5, u64::MAX] }))?, json!({ "a": [1.5, u64::MAX] }));

    assert_eq!(api.files().read("a b/ü.txt")?, "file a b/ü.txt");
    for path in ["..", "a/../b", ""] {
        assert!(matches!(api.files().read(path), Err(Error::Argument(_))));
    }
    assert_eq!(api.files().upload(&[0, 255, 10])?, [0, 255, 10]);
    assert!(api.files().upload(&[])?.is_empty());
    let whole = api.files().export()?;
    assert_eq!((whole.status().as_u16(), &whole.headers()["x-rows"], whole.body().as_slice()), (200, &http::HeaderValue::from_static("1"), &b"id,name\n"[..]));
    assert_eq!(api.files().moved()?.status().as_u16(), 302);

    assert_eq!(api.access().login(&Login { user: "ada&co".into(), password: "p w".into(), remember: None })?, "ada&co:p w:false");
    #[allow(deprecated)]
    let old = api.access().old()?;
    assert_eq!(old, "old");
    assert_eq!(api.health().health()?, "ok");

    let auths = [
        (bearer.clone(), "bearer"),
        (Auth { basic: Some(("ada".into(), "päss".into())), ..Auth::default() }, "basic"),
        (Auth { api_key: Some(("X-API-Key".into(), "s3cret".into())), ..Auth::default() }, "api_key"),
        (Auth { cookies: BTreeMap::from([("session".into(), "s3cret".into())]), ..Auth::default() }, "cookie"),
    ];
    for (auth, scheme) in &auths {
        assert_eq!(Client::new(&base, auth.clone()).access().me()?.scheme, *scheme);
    }
    assert!(!format!("{bearer:?}").contains("s3cret"));
    assert_eq!(fails(Code::Unauthorized, Client::new(&base, Auth::default()).access().me()).status, 401);
    assert_eq!(fails(Code::Forbidden, Client::new(&base, auths[2].0.clone()).items().add(&item)).status, 403);

    let hasty = Client { transport: Box::new(Ureq::new(Some(Duration::from_millis(100)))), ..Client::new(&base, Auth::default()) };
    assert!(matches!(hasty.access().slow(), Err(Error::Transport(_))));
    let stub = Client { transport: Box::new(Stub), ..Client::new("http://stub/", Auth::default()) };
    #[allow(deprecated)]
    let gateway = fails(Code::Unknown("unknown".into()), stub.access().old());
    assert_eq!((gateway.status, gateway.body.as_slice()), (502, &b"GET http://stub/old"[..]));
    println!("rust: every operation and every failure");
    Ok(())
}

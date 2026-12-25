#include "shop.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(x) ((x) ? (void)0 : (fprintf(stderr, "line %d: %s\n", __LINE__, #x), exit(1)))
#define SAME(got, want) CHECK((got) && !strcmp((got), (want)))
#define COUNT(list) (sizeof(list) / sizeof *(list))

static const char *stub(void *data, const shop_request *request, shop_arena *arena, shop_response *response) {
    (void)arena;
    snprintf(data, 64, "%s %s", request->method, request->url);
    response->status = 502;
    response->body = (shop_bytes){data, strlen(data)};
    return NULL;
}

int main(void) {
    const char *base = getenv("BASE_URL");
    shop_client client = {.base_url = base, .auth = {.bearer = "s3cret"}};
    const shop_client *api = &client;
    shop_arena *a = shop_arena_new();
    shop_error e = {0};
    CHECK(base && a);

    shop_item lamp;
    CHECK(shop_items_get(api, a, UINT64_MAX, &lamp, &e) == SHOP_OK);
    CHECK(lamp.id == UINT64_MAX && lamp.in_stock == INT64_MIN && lamp.size == SHOP_SIZE_EXTRA_LARGE && lamp.price == 9.5);
    SAME(lamp.name, "Lamp é");
    SAME(lamp.class_, "a");
    SAME(lamp.extra, "null");
    CHECK(lamp.payment->kind == SHOP_PAYMENT_CASH && lamp.events.len == 1 && lamp.events.items[0].kind == SHOP_EVENT_DELETED);
    CHECK(lamp.notes.len == 2 && !lamp.notes.items[0] && !strcmp(lamp.notes.items[1], "x"));
    CHECK(shop_items_get(api, a, 0, &lamp, &e) == SHOP_ERROR_ITEM_MISSING && e.status == 404);
    SAME(e.message, "There is no item with this id.");
    SAME(e.name, "item_missing");
    CHECK(shop_items_get(api, a, 1, &lamp, NULL) == SHOP_ERROR_SHOP_CLOSED);
    CHECK(shop_items_get(api, a, 7, &lamp, &e) == SHOP_OK);

    shop_string_array texts;
    CHECK(shop_items_list(api, a, "acme", NULL, &texts, &e) == SHOP_OK && texts.len == 5);
    SAME(texts.items[0], "0");
    const char *tags[] = {"a&b", "c d"};
    uint32_t limit = 5, most = 500;
    shop_size small = SHOP_SIZE_SMALL;
    shop_string_array tag_list = {tags, COUNT(tags)};
    shop_items_list_options some = {.limit = &limit, .size = &small, .tags = &tag_list, .sid = "s1"};
    CHECK(shop_items_list(api, a, "acme", &some, &texts, &e) == SHOP_OK);
    SAME(texts.items[0], "5");
    SAME(texts.items[1], "small");
    SAME(texts.items[2], "a&b+c d");
    SAME(texts.items[4], "s1");
    some.limit = &most;
    CHECK(shop_items_list(api, a, "acme", &some, &texts, &e) == SHOP_ERROR_VALIDATION_FAILED && e.status == 400 && e.issue_count == 1);
    SAME(e.issues[0].path, "query.limit");

    CHECK(shop_items_labels(api, a, NULL, &texts, &e) == SHOP_OK && texts.len == 3);
    for (size_t i = 0; i < 3; i++) SAME(texts.items[i], "");
    const char *label[] = {"a", "b&c", "d=e"}, *query[] = {"x,y", "y", "z"};
    uint32_t rank[] = {1, 2, 3};
    shop_string_array label_list = {label, 1}, query_list = {query, 1};
    shop_u32_array rank_list = {rank, 1};
    shop_items_labels_options lists = {.labels = &label_list, .ranks = &rank_list, .tags = &query_list};
    CHECK(shop_items_labels(api, a, &lists, &texts, &e) == SHOP_OK);
    SAME(texts.items[0], "a");
    SAME(texts.items[1], "1");
    SAME(texts.items[2], "x,y");
    label_list.len = rank_list.len = query_list.len = 3;
    query[0] = "x";
    CHECK(shop_items_labels(api, a, &lists, &texts, &e) == SHOP_OK);
    SAME(texts.items[0], "a|b&c|d=e");
    SAME(texts.items[1], "1|2|3");
    SAME(texts.items[2], "x|y|z");
    const char *wrong[] = {"a,b", "", " "};
    for (size_t i = 0; i < 3; i++) {
        label[2] = wrong[i];
        CHECK(shop_items_labels(api, a, &lists, &texts, &e) == SHOP_ERROR_ARGUMENT);
    }

    shop_search found;
    CHECK(shop_items_search(api, a, "é+ä&=", NULL, &found, &e) == SHOP_OK && *found.limit == 20 && !found.after && found.sizes->len == 0);
    SAME(found.q, "é+ä&=");
    uint64_t after = UINT64_MAX;
    bool yes = true;
    shop_size both[] = {SHOP_SIZE_SMALL, SHOP_SIZE_EXTRA_LARGE};
    shop_size_array sizes = {both, COUNT(both)};
    shop_items_search_options full = {.limit = &limit, .after = &after, .exact = &yes, .sizes = &sizes};
    CHECK(shop_items_search(api, a, "5", &full, &found, &e) == SHOP_OK && *found.after == UINT64_MAX && *found.exact && found.sizes->len == 2);
    SAME(found.q, "5");

    shop_event events[] = {
        {.kind = SHOP_EVENT_CREATED, .as.created = {.id = UINT64_MAX}},
        {.kind = SHOP_EVENT_MOVED, .as.moved = {.from = "a", .to = "b"}},
        {.kind = SHOP_EVENT_DELETED},
        {.kind = SHOP_EVENT_DELETED},
    };
    const char *notes[] = {"n", NULL};
    struct shop_u64_dict_entry counts[] = {{"a b", UINT64_MAX}};
    shop_payment card = {.kind = SHOP_PAYMENT_CARD, .as.card = {.number = "4242", .month = 12}};
    shop_payment transfer = {.kind = SHOP_PAYMENT_TRANSFER, .as.transfer = {.iban = "DE1"}};
    lamp.payment = &transfer;
    shop_item item = {
        .id = UINT64_MAX, .name = "a \"b\" \\ \n", .price = 0.25, .size = SHOP_SIZE_SMALL, .in_stock = INT64_MIN, .class_ = "c", .on_sale = &yes,
        .payment = &card, .events = {events, 3}, .parts = {&lamp, 1}, .counts = {counts, 1}, .notes = {notes, 2},
        .extra = "{\"deep\":[1,\"2\",null,12345678901234567890]}",
    };
    shop_item back;
    CHECK(shop_items_add(api, a, &item, &back, &e) == SHOP_OK);
    CHECK(back.id == item.id && back.in_stock == item.in_stock && back.price == item.price && *back.on_sale && *back.stars == 3 && back.size == item.size);
    SAME(back.name, item.name);
    SAME(back.extra, item.extra);
    CHECK(back.payment->kind == SHOP_PAYMENT_CARD && back.payment->as.card.month == 12);
    CHECK(back.events.len == 3 && back.events.items[0].as.created.id == UINT64_MAX && back.events.items[2].kind == SHOP_EVENT_DELETED);
    SAME(back.events.items[1].as.moved.to, "b");
    SAME(back.parts.items[0].payment->as.transfer.iban, "DE1");
    CHECK(back.counts.len == 1 && back.counts.items[0].value == UINT64_MAX && !back.notes.items[1]);
    item.name = "taken";
    CHECK(shop_items_add(api, a, &item, &back, &e) == SHOP_ERROR_NAME_TAKEN && e.status == 409);
    SAME(e.fix, "Choose another name.");
    item.name = "";
    CHECK(shop_items_add(api, a, &item, &back, &e) == SHOP_ERROR_VALIDATION_FAILED);
    SAME(e.issues[0].message, "must have at least 1 characters");
    item.name = NULL;
    CHECK(shop_items_add(api, a, &item, &back, &e) == SHOP_ERROR_ARGUMENT);
    item.name = "\xff";
    CHECK(shop_items_add(api, a, &item, &back, &e) == SHOP_ERROR_ARGUMENT);

    const char *text;
    CHECK(shop_items_rename(api, a, 7, "new", &text, &e) == SHOP_OK);
    SAME(text, "7 is new");
    CHECK(shop_items_rename(api, a, 0, "new", &text, &e) == SHOP_ERROR_ITEM_MISSING);
    CHECK(shop_items_delete(api, a, 7, &e) == SHOP_OK && shop_items_delete(api, a, 0, &e) == SHOP_ERROR_ITEM_MISSING);
    uint64_t count;
    CHECK(shop_items_count(api, a, SHOP_SIZE_SMALL, &count, &e) == SHOP_OK && count == 1);
    CHECK(shop_items_count(api, a, SHOP_SIZE_EXTRA_LARGE, &count, &e) == SHOP_OK && count == UINT64_MAX);
    shop_event_array list = {events + 1, 3};
    shop_u64_dict seen;
    CHECK(shop_items_events(api, a, &list, &seen, &e) == SHOP_OK && seen.len == 2 && seen.items[1].value == 2);
    SAME(seen.items[0].key, "a>b");
    CHECK(shop_items_nickname(api, a, "ada", &text, &e) == SHOP_OK);
    SAME(text, "little ada");
    CHECK(shop_items_nickname(api, a, "nobody", &text, &e) == SHOP_OK && !text);
    CHECK(shop_items_echo(api, a, "{\"a\":[1.5,18446744073709551615]}", &text, &e) == SHOP_OK);
    SAME(text, "{\"a\":[1.5,18446744073709551615]}");

    CHECK(shop_files_read(api, a, "a b/ü.txt", &text, &e) == SHOP_OK);
    SAME(text, "file a b/ü.txt");
    const char *paths[] = {"..", "a/../b", "", "a/"};
    for (size_t i = 0; i < COUNT(paths); i++) CHECK(shop_files_read(api, a, paths[i], &text, &e) == SHOP_ERROR_ARGUMENT);
    shop_bytes bytes = {"\0\xff\n", 3}, same;
    CHECK(shop_files_upload(api, a, bytes, &same, &e) == SHOP_OK && same.len == 3 && !memcmp(same.data, bytes.data, 3));
    CHECK(shop_files_upload(api, a, (shop_bytes){0}, &same, &e) == SHOP_OK && same.len == 0);
    shop_response whole;
    CHECK(shop_files_export(api, a, &whole, &e) == SHOP_OK && whole.status == 200 && whole.body.len == 8);
    bool rows = false;
    for (size_t i = 0; i < whole.header_count; i++) rows |= !strcmp(whole.headers[i].name, "x-rows") && !strcmp(whole.headers[i].value, "1");
    CHECK(rows);
    CHECK(shop_files_moved(api, a, &whole, &e) == SHOP_OK && whole.status == 302);

    shop_login login = {.user = "ada&co", .password = "p w"};
    CHECK(shop_access_login(api, a, &login, &text, &e) == SHOP_OK);
    SAME(text, "ada&co:p w:false");
    CHECK(shop_access_old(api, a, &text, &e) == SHOP_OK);
    SAME(text, "old");
    CHECK(shop_health_health(api, a, &text, &e) == SHOP_OK);

    shop_pair session = {"session", "s3cret"}, bad = {"session", "a;b"}, line = {"X-A", "1\r\nX-B: 2"};
    shop_auth auths[] = {{.bearer = "s3cret"}, {.username = "ada", .password = "päss"}, {.api_key = "s3cret"}, {.cookies = &session, .cookie_count = 1}};
    const char *schemes[] = {"bearer", "basic", "api_key", "cookie"};
    shop_caller me;
    for (size_t i = 0; i < COUNT(auths); i++) {
        shop_client one = {.base_url = base, .auth = auths[i]};
        CHECK(shop_access_me(&one, a, &me, &e) == SHOP_OK);
        SAME(me.scheme, schemes[i]);
    }
    shop_client nobody = {.base_url = base}, keyed = {.base_url = base, .auth = auths[2]};
    CHECK(shop_access_me(&nobody, a, &me, &e) == SHOP_ERROR_UNAUTHORIZED && e.status == 401);
    item.name = "x";
    CHECK(shop_items_add(&keyed, a, &item, &back, &e) == SHOP_ERROR_FORBIDDEN && e.status == 403);
    shop_client odd = {.base_url = base, .auth = {.cookies = &bad, .cookie_count = 1}}, split = {.base_url = base, .headers = &line, .header_count = 1};
    CHECK(shop_access_me(&odd, a, &me, &e) == SHOP_ERROR_ARGUMENT && shop_access_me(&split, a, &me, &e) == SHOP_ERROR_ARGUMENT);

    shop_client hasty = {.base_url = base, .timeout_ms = 100};
    CHECK(shop_access_slow(&hasty, a, &text, &e) == SHOP_ERROR_TRANSPORT && e.status == 0);
    char said[64];
    shop_client fake = {.base_url = "http://stub/", .transport = stub, .transport_data = said};
    CHECK(shop_access_old(&fake, a, &text, &e) == SHOP_ERROR_UNKNOWN && e.status == 502 && e.body.data == said);
    SAME((const char *)e.body.data, "GET http://stub/old");
    shop_arena_free(a);
    puts("c: every operation and every failure");
    return 0;
}

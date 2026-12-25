package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"reflect"
	"strings"
	"time"

	"check/shop"
)

func same(got, want any) {
	if !reflect.DeepEqual(got, want) {
		panic(fmt.Sprintf("got %#v, want %#v", got, want))
	}
}

func ok[T any](value T, err error) T {
	if err != nil {
		panic(err)
	}
	return value
}

func fails(kind *shop.Error, err error) *shop.Error {
	var found *shop.Error
	if !errors.Is(err, kind) || !errors.As(err, &found) {
		panic(fmt.Sprintf("got %v, want %s", err, kind.Code))
	}
	return found
}

func failure[T any](_ T, err error) error { return err }

type stub func(*http.Request) (*http.Response, error)

func (s stub) Do(r *http.Request) (*http.Response, error) { return s(r) }

func main() {
	ctx := context.Background()
	base := os.Getenv("BASE_URL")
	api := shop.New(shop.Options{BaseURL: base, Auth: shop.Auth{Bearer: "s3cret"}})
	const most, least = uint64(math.MaxUint64), int64(math.MinInt64)

	lamp := ok(api.Items.Get(ctx, most))
	same([]any{lamp.ID, lamp.InStock, lamp.Name, lamp.Size, lamp.Price}, []any{most, least, "Lamp é", shop.SizeExtraLarge, 9.5})
	same([]any{lamp.Payment, lamp.Events, lamp.Notes, *lamp.Class}, []any{
		&shop.Payment{Cash: &shop.PaymentCash{}}, []shop.Event{{Deleted: &shop.EventDeleted{}}}, []*string{nil, shop.Ptr("x")}, "a"})
	missing := fails(shop.ErrItemMissing, failure(api.Items.Get(ctx, 0)))
	same([]any{missing.Status, missing.Code, missing.Message}, []any{404, "item_missing", "There is no item with this id."})
	same(fails(shop.ErrShopClosed, failure(api.Items.Get(ctx, 1))).Status, 503)

	same(ok(api.Items.List(ctx, "acme", nil)), []string{"0", "-", "", "acme", "-"})
	same(ok(api.Items.List(ctx, "acme", &shop.ItemsListOptions{
		Limit: shop.Ptr(uint32(5)), Size: shop.Ptr(shop.SizeSmall), Tags: []string{"a&b", "c d"}, Sid: shop.Ptr("s1"),
	})), []string{"5", "small", "a&b+c d", "acme", "s1"})
	invalid := fails(shop.ErrValidationFailed, failure(api.Items.List(ctx, "acme", &shop.ItemsListOptions{Limit: shop.Ptr(uint32(500))})))
	same([]any{invalid.Status, invalid.Issues[0].Path}, []any{400, "query.limit"})

	same(ok(api.Items.Labels(ctx, nil)), []string{"", "", ""})
	same(ok(api.Items.Labels(ctx, &shop.ItemsLabelsOptions{Labels: []string{"a b"}, Ranks: []uint32{7}, Tags: []string{"x,y"}})), []string{"a b", "7", "x,y"})
	many := shop.ItemsLabelsOptions{Labels: []string{"a", "b&c", "d=e"}, Ranks: []uint32{1, 2, 3}, Tags: []string{"x", "y", "z"}}
	same(ok(api.Items.Labels(ctx, &many)), []string{"a|b&c|d=e", "1|2|3", "x|y|z"})
	for _, item := range []string{"a,b", "", " "} {
		same(failure(api.Items.Labels(ctx, &shop.ItemsLabelsOptions{Labels: []string{"ok", item}})) != nil, true)
	}

	same(ok(api.Items.Search(ctx, "é+ä&=", nil)), shop.Search{Q: "é+ä&=", Limit: shop.Ptr(uint32(20)), Sizes: []shop.Size{}})
	sizes := []shop.Size{shop.SizeSmall, shop.SizeExtraLarge}
	same(ok(api.Items.Search(ctx, "5", &shop.ItemsSearchOptions{Limit: shop.Ptr(uint32(7)), After: shop.Ptr(most), Exact: shop.Ptr(true), Sizes: sizes})),
		shop.Search{Q: "5", Limit: shop.Ptr(uint32(7)), After: shop.Ptr(most), Exact: shop.Ptr(true), Sizes: sizes})

	part := lamp
	part.Payment = &shop.Payment{Transfer: &shop.PaymentTransfer{Iban: "DE1"}}
	item := shop.Item{
		ID: most, Name: "a \"b\" <\\> \n", Price: 0.25, Size: shop.SizeSmall, InStock: least, Class: shop.Ptr("c"), OnSale: shop.Ptr(true),
		Stars: shop.Ptr(uint8(5)), Tags: []string{"x"}, Payment: &shop.Payment{Card: &shop.PaymentCard{Number: "4242", Month: 12}},
		Events: []shop.Event{{Created: &shop.EventCreated{ID: most}}, {Moved: &shop.EventMoved{From: "a", To: "b"}}, {Deleted: &shop.EventDeleted{}}},
		Parts:  []shop.Item{part}, Counts: map[string]uint64{"a b": most}, Notes: []*string{shop.Ptr("n"), nil},
		Extra: map[string]any{"deep": []any{json.Number("1"), "2", nil, json.Number("12345678901234567890")}},
	}
	same(ok(api.Items.Add(ctx, item)), item)
	bare := ok(api.Items.Add(ctx, shop.Item{Name: "bare", Size: shop.SizeSmall}))
	same([]any{bare.Events, *bare.Stars}, []any{[]shop.Event{}, uint8(3)})
	renamed := item
	renamed.Name = "taken"
	taken := fails(shop.ErrNameTaken, failure(api.Items.Add(ctx, renamed)))
	same([]any{taken.Status, taken.Fix}, []any{409, "Choose another name."})
	renamed.Name = ""
	same(fails(shop.ErrValidationFailed, failure(api.Items.Add(ctx, renamed))).Issues,
		[]shop.Issue{{Path: "body.name", Code: "too_short", Message: "must have at least 1 characters"}})

	same(ok(api.Items.Rename(ctx, 7, "new")), "7 is new")
	fails(shop.ErrItemMissing, failure(api.Items.Rename(ctx, 0, "new")))
	same(api.Items.Delete(ctx, 7), nil)
	fails(shop.ErrItemMissing, api.Items.Delete(ctx, 0))
	same([]uint64{ok(api.Items.Count(ctx, shop.SizeSmall)), ok(api.Items.Count(ctx, shop.SizeExtraLarge))}, []uint64{1, most})
	same(ok(api.Items.Events(ctx, []shop.Event{{Moved: &shop.EventMoved{From: "a", To: "b"}}, {Deleted: &shop.EventDeleted{}}, {Deleted: &shop.EventDeleted{}}})),
		map[string]uint64{"a>b": 1, "deleted": 2})
	same(len(ok(api.Items.Events(ctx, nil))), 0)
	same([]*string{ok(api.Items.Nickname(ctx, "ada")), ok(api.Items.Nickname(ctx, "nobody"))}, []*string{shop.Ptr("little ada"), nil})
	same(ok(api.Items.Echo(ctx, map[string]any{"a": []any{1.5, most}})), map[string]any{"a": []any{json.Number("1.5"), json.Number("18446744073709551615")}})

	same(ok(api.Files.Read(ctx, "a b/ü.txt")), "file a b/ü.txt")
	for _, path := range []string{"..", "a/../b", ""} {
		same(failure(api.Files.Read(ctx, path)) != nil, true)
	}
	same(ok(api.Files.Upload(ctx, []byte{0, 255, 10})), []byte{0, 255, 10})
	whole := ok(api.Files.Export(ctx))
	same([]any{whole.StatusCode, whole.Header.Get("X-Rows"), string(ok(io.ReadAll(whole.Body)))}, []any{200, "1", "id,name\n"})
	same(ok(api.Files.Moved(ctx)).StatusCode, 302)

	same(ok(api.Access.Login(ctx, shop.Login{User: "ada&co", Password: "p w"})), "ada&co:p w:false")
	same(ok(api.Access.Old(ctx)), "old")
	same(ok(api.Health.Health(ctx)), "ok")
	_, hidden := reflect.TypeOf(api.Access).MethodByName("Hidden")
	same(hidden, false)

	auths := []shop.Auth{{Bearer: "s3cret"}, {Username: "ada", Password: "päss"}, {APIKey: "s3cret"}, {Cookies: map[string]string{"session": "s3cret"}}}
	for i, scheme := range []string{"bearer", "basic", "api_key", "cookie"} {
		same(ok(shop.New(shop.Options{BaseURL: base, Auth: auths[i]}).Access.Me(ctx)).Scheme, scheme)
	}
	later := shop.Options{BaseURL: base, AuthFunc: func(context.Context) (shop.Auth, error) { return auths[0], nil }}
	same(ok(shop.New(later).Access.Me(ctx)).Name, "ada")
	same(fails(shop.ErrUnauthorized, failure(shop.New(shop.Options{BaseURL: base}).Access.Me(ctx))).Status, 401)
	same(fails(shop.ErrForbidden, failure(shop.New(shop.Options{BaseURL: base, Auth: auths[2]}).Items.Add(ctx, item))).Status, 403)

	short, cancel := context.WithTimeout(ctx, 100*time.Millisecond)
	defer cancel()
	same(errors.Is(failure(api.Access.Slow(short)), context.DeadlineExceeded), true)
	bad := shop.New(shop.Options{BaseURL: "http://stub/", HTTP: stub(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 502, Body: io.NopCloser(strings.NewReader(r.Method + " " + r.URL.String()))}, nil
	})})
	var gateway *shop.Error
	same(errors.As(failure(bad.Access.Old(ctx)), &gateway), true)
	same([]any{gateway.Status, gateway.Code, string(gateway.Body)}, []any{502, "unknown", "GET http://stub/old"})
	fmt.Println("go: every operation and every failure")
}

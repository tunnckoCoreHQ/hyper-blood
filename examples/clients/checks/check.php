<?php

declare(strict_types=1);

use Shop as S;

require __DIR__ . '/shop.php';

function same(mixed $got, mixed $want): void
{
    if ($got != $want || gettype($got) !== gettype($want)) {
        throw new LogicException('got ' . var_export($got, true) . "\nwant " . var_export($want, true));
    }
}

/**
 * @template T of Throwable
 * @param class-string<T> $kind
 * @return T
 */
function fails(string $kind, Closure $call): Throwable
{
    try {
        $call();
    } catch (Throwable $error) {
        return $error instanceof $kind ? $error : throw $error;
    }
    throw new LogicException("expected $kind");
}

$base = (string) getenv('BASE_URL');
$api = new S\Client($base, new S\Auth(bearer: 's3cret'));
const MOST = '18446744073709551615';

$lamp = $api->items->get(MOST);
same([$lamp->id, $lamp->inStock, $lamp->name, $lamp->size, $lamp->price], [MOST, PHP_INT_MIN, 'Lamp é', S\Size::ExtraLarge, 9.5]);
same([$lamp->payment, $lamp->events, $lamp->notes, $lamp->class_], [new S\PaymentCash(), [new S\EventDeleted()], [null, 'x'], 'a']);
$missing = fails(S\ItemMissingException::class, fn () => $api->items->get(0));
same([$missing->status, $missing->name, $missing->getMessage()], [404, 'item_missing', 'There is no item with this id.']);
same(fails(S\ShopClosedException::class, fn () => $api->items->get(1))->status, 503);

same($api->items->list('acme'), ['0', '-', '', 'acme', '-']);
same($api->items->list('acme', limit: 5, size: S\Size::Small, tags: ['a&b', 'c d'], sid: 's1'), ['5', 'small', 'a&b+c d', 'acme', 's1']);
$invalid = fails(S\ValidationFailedException::class, fn () => $api->items->list('acme', limit: 500));
same([$invalid->status, $invalid->issues[0]->path], [400, 'query.limit']);

same($api->items->labels(), ['', '', '']);
same($api->items->labels(labels: ['a b'], ranks: [7], tags: ['x,y']), ['a b', '7', 'x,y']);
same($api->items->labels(labels: ['a', 'b&c', 'd=e'], ranks: [1, 2, 3], tags: ['x', 'y', 'z']), ['a|b&c|d=e', '1|2|3', 'x|y|z']);
foreach (['a,b', '', ' '] as $item) {
    fails(InvalidArgumentException::class, fn () => $api->items->labels(labels: ['ok', $item]));
}

same($api->items->search('é+ä&='), new S\Search('é+ä&=', limit: 20, sizes: []));
$sizes = [S\Size::Small, S\Size::ExtraLarge];
same($api->items->search('5', limit: 7, after: MOST, exact: true, sizes: $sizes), new S\Search('5', limit: 7, after: MOST, exact: true, sizes: $sizes));

$item = static fn (string $name): S\Item => new S\Item(
    id: MOST,
    name: $name,
    price: 0.25,
    size: S\Size::Small,
    inStock: PHP_INT_MIN,
    class_: 'c',
    onSale: true,
    stars: 5,
    tags: ['x'],
    payment: new S\PaymentCard('4242', 12),
    events: [new S\EventCreated(MOST), new S\EventMoved('a', 'b'), new S\EventDeleted()],
    parts: [new S\Item(1, 'part', 2.0, S\Size::Small, 0, [], [], [], [], null, payment: new S\PaymentTransfer('DE1'), onSale: false, stars: 3, tags: [])],
    counts: ['a b' => MOST],
    notes: ['n', null],
    extra: (object) ['deep' => [1, '2', null, new stdClass(), []]],
);
same($api->items->add($item("a \"b\" \\ \n \$x")), $item("a \"b\" \\ \n \$x"));
$taken = fails(S\NameTakenException::class, fn () => $api->items->add($item('taken')));
same([$taken->status, $taken->fix], [409, 'Choose another name.']);
$nameless = fails(S\ValidationFailedException::class, fn () => $api->items->add($item('')));
same($nameless->issues, [new S\Issue('body.name', 'too_short', 'must have at least 1 characters')]);

same($api->items->rename(7, 'new'), '7 is new');
fails(S\ItemMissingException::class, fn () => $api->items->rename(0, 'new'));
$api->items->delete(7);
fails(S\ItemMissingException::class, fn () => $api->items->delete(0));
same([$api->items->count(S\Size::Small), $api->items->count(S\Size::ExtraLarge)], [1, MOST]);
same($api->items->events([new S\EventMoved('a', 'b'), new S\EventDeleted(), new S\EventDeleted()]), ['a>b' => 1, 'deleted' => 2]);
same([$api->items->nickname('ada'), $api->items->nickname('nobody')], ['little ada', null]);
same($api->items->echo(['a' => [1.5, 7]]), (object) ['a' => [1.5, 7]]);

same($api->files->read('a b/ü.txt'), 'file a b/ü.txt');
foreach (['..', 'a/../b', ''] as $path) {
    fails(InvalidArgumentException::class, fn () => $api->files->read($path));
}
fails(InvalidArgumentException::class, fn () => $api->items->get('1; drop'));
same($api->files->upload("\0\xff\n"), "\0\xff\n");
$whole = $api->files->export();
same([$whole->status, $whole->headers['x-rows'], $whole->body], [200, '1', "id,name\n"]);
same($api->files->moved()->status, 302);

same($api->access->login(new S\Login('ada&co', 'p w')), 'ada&co:p w:false');
same($api->access->old(), 'old');
same($api->health->health(), 'ok');
same(method_exists($api->access, 'hidden'), false);

$auths = [new S\Auth(bearer: 's3cret'), new S\Auth(basic: ['ada', 'päss']), new S\Auth(apiKey: 's3cret'), new S\Auth(cookies: ['session' => 's3cret'])];
same(array_map(fn (S\Auth $auth): string => (new S\Client($base, $auth))->access->me()->scheme, $auths), ['bearer', 'basic', 'api_key', 'cookie']);
same((new S\Client($base, fn (): S\Auth => $auths[0]))->access->me()->name, 'ada');
same(str_contains(print_r($auths, true), 's3cret'), false);
same(fails(S\UnauthorizedException::class, fn () => (new S\Client($base))->access->me())->status, 401);
same(fails(S\ForbiddenException::class, fn () => (new S\Client($base, $auths[2]))->items->add($item('x')))->status, 403);

same(fails(RuntimeException::class, fn () => (new S\Client($base, timeout: 0.1))->access->slow())->getCode(), CURLE_OPERATION_TIMEDOUT);
$stub = new S\Client('http://stub/', transport: fn (S\Request $r): S\Response => new S\Response(502, [], "{$r->method} {$r->url}"));
$gateway = fails(S\ApiException::class, fn () => $stub->access->old());
same([$gateway->status, $gateway->name, $gateway->body], [502, 'unknown', 'GET http://stub/old']);
echo "php: every operation and every failure\n";

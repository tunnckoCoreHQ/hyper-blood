import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'shop.dart';

String show(Object? value) => switch (value) {
  List() => '[${value.map(show).join(', ')}]',
  Map() => '{${value.entries.map((e) => '${e.key}: ${show(e.value)}').join(', ')}}',
  Item() => 'Item${show([value.id, value.name, value.price, value.size, value.inStock, value.class_, value.onSale, value.stars, value.tags, value.payment, value.events, value.parts, value.counts, value.notes, value.extra])}',
  PaymentCard() => 'Card${show([value.number, value.month])}',
  PaymentTransfer() => 'Transfer${show([value.iban, value.note])}',
  EventCreated() => 'Created${value.id}',
  EventMoved() => 'Moved${show([value.from, value.to])}',
  Search() => 'Search${show([value.q, value.limit, value.after, value.exact, value.sizes])}',
  Issue() => 'Issue${show([value.path, value.code, value.message])}',
  _ => '${value.runtimeType} $value',
};

void same(Object? got, Object? want) {
  if (show(got) != show(want)) throw StateError('got ${show(got)}, want ${show(want)}');
}

Future<E> fails<E extends Object>(Future<Object?> Function() call) async {
  try {
    await call();
  } on E catch (error) {
    return error;
  }
  throw StateError('expected $E');
}

Future<void> main() async {
  final base = Platform.environment['BASE_URL']!;
  const bearer = Auth(bearer: 's3cret');
  final api = Client(base, auth: () => bearer);
  final most = BigInt.parse('18446744073709551615');
  const least = -9223372036854775808;
  final zero = BigInt.zero, one = BigInt.one, seven = BigInt.from(7);

  final lamp = await api.items.get_(most);
  same([lamp.id, lamp.inStock, lamp.name, lamp.size, lamp.price], [most, least, 'Lamp é', Size.extraLarge, 9.5]);
  same([lamp.payment, lamp.events, lamp.notes, lamp.class_], [const PaymentCash(), const [EventDeleted()], [null, 'x'], 'a']);
  final missing = await fails<ItemMissingException>(() => api.items.get_(zero));
  same([missing.status, missing.code, missing.message], [404, 'item_missing', 'There is no item with this id.']);
  same((await fails<ShopClosedException>(() => api.items.get_(one))).status, 503);

  same(await api.items.list('acme'), ['0', '-', '', 'acme', '-']);
  same(await api.items.list('acme', limit: 5, size: Size.small, tags: ['a&b', 'c d'], sid: 's1'), ['5', 'small', 'a&b+c d', 'acme', 's1']);
  final invalid = await fails<ValidationFailedException>(() => api.items.list('acme', limit: 500));
  same([invalid.status, invalid.issues[0].path], [400, 'query.limit']);

  same(await api.items.labels(), ['', '', '']);
  same(await api.items.labels(labels: ['a b'], ranks: [7], tags: ['x,y']), ['a b', '7', 'x,y']);
  same(await api.items.labels(labels: ['a', 'b&c', 'd=e'], ranks: [1, 2, 3], tags: ['x', 'y', 'z']), ['a|b&c|d=e', '1|2|3', 'x|y|z']);
  for (final item in ['a,b', '', ' ']) {
    await fails<ArgumentError>(() => api.items.labels(labels: ['ok', item]));
  }

  same(await api.items.search('é+ä&='), const Search(q: 'é+ä&=', limit: 20, sizes: []));
  const sizes = [Size.small, Size.extraLarge];
  same(await api.items.search('5', limit: 7, after: most, exact: true, sizes: sizes), Search(q: '5', limit: 7, after: most, exact: true, sizes: sizes));

  Item item(String name) => Item(
    id: most, name: name, price: 0.25, size: Size.small, inStock: least, class_: 'c', onSale: true, stars: 5, tags: const ['x'],
    payment: const PaymentCard(number: '4242', month: 12),
    events: [EventCreated(id: most), const EventMoved(from: 'a', to: 'b'), const EventDeleted()],
    parts: [Item(id: one, name: 'part', price: 2, size: Size.small, inStock: 0, onSale: false, stars: 3, tags: const [], payment: const PaymentTransfer(iban: 'DE1'), events: const [], parts: const [], counts: const {}, notes: const [], extra: null)],
    counts: {'a b': most}, notes: const ['n', null], extra: {'deep': [1, '2', null, BigInt.parse('12345678901234567890')]},
  );
  same(await api.items.add(item('a "b" \\ \n \$x 1234567890123456')), item('a "b" \\ \n \$x 1234567890123456'));
  final taken = await fails<NameTakenException>(() => api.items.add(item('taken')));
  same([taken.status, taken.fix], [409, 'Choose another name.']);
  final nameless = await fails<ValidationFailedException>(() => api.items.add(item('')));
  same(nameless.issues, [const Issue('body.name', 'too_short', 'must have at least 1 characters')]);

  same(await api.items.rename(seven, 'new'), '7 is new');
  await fails<ItemMissingException>(() => api.items.rename(zero, 'new'));
  await api.items.delete(seven);
  await fails<ItemMissingException>(() async => await api.items.delete(zero) as Object?);
  same([await api.items.count(Size.small), await api.items.count(Size.extraLarge)], [one, most]);
  same(await api.items.events(const [EventMoved(from: 'a', to: 'b'), EventDeleted(), EventDeleted()]), {'a>b': one, 'deleted': BigInt.two});
  same([await api.items.nickname('ada'), await api.items.nickname('nobody')], ['little ada', null]);
  same(await api.items.echo({'a': [1.5, most, 7]}), {'a': [1.5, most, 7]});

  same(await api.files.read('a b/ü.txt'), 'file a b/ü.txt');
  for (final path in ['..', 'a/../b', '']) {
    await fails<ArgumentError>(() => api.files.read(path));
  }
  same((await api.files.upload(Uint8List.fromList([0, 255, 10]))).toList(), [0, 255, 10]);
  final whole = await api.files.export_();
  same([whole.statusCode, whole.headers['x-rows'], whole.body], [200, '1', 'id,name\n']);
  same((await api.files.moved()).statusCode, 302);

  same(await api.access.login(const Login(user: 'ada&co', password: 'p w')), 'ada&co:p w:false');
  // ignore: deprecated_member_use
  same(await api.access.old(), 'old');
  same(await api.health.health(), 'ok');

  const auths = [bearer, Auth(basic: ('ada', 'päss')), Auth(apiKey: 's3cret'), Auth(cookies: {'session': 's3cret'})];
  same([for (final auth in auths) (await Client(base, auth: () async => auth).access.me()).scheme], ['bearer', 'basic', 'api_key', 'cookie']);
  same((await fails<UnauthorizedException>(() => Client(base).access.me())).status, 401);
  same((await fails<ForbiddenException>(() => Client(base, auth: () => auths[2]).items.add(item('x')))).status, 403);

  await fails<TimeoutException>(() => Client(base, timeout: const Duration(milliseconds: 100)).access.slow());
  final stub = Client('http://stub/', client: MockClient((r) async => http.Response.bytes(utf8.encode('${r.method} ${r.url}'), 502)));
  // ignore: deprecated_member_use
  final gateway = await fails<ApiException>(() => stub.access.old());
  same([gateway.status, gateway.code, gateway.body], [502, 'unknown', 'GET http://stub/old']);
  stdout.writeln('dart: every operation and every failure');
  exit(0);
}

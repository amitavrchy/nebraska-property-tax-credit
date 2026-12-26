import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'package:nebraska_property_tax_credit/kit/api.dart';
import 'package:nebraska_property_tax_credit/kit/format.dart';
import 'package:nebraska_property_tax_credit/kit/ui.dart' show today;

import 'fake.dart';

void main() {
  Api api(FakeServer s, MemoryVault v) => Api('http://api.test', v, client: s.client, wait: Duration.zero);

  test('several calls that find the token expired share one refresh and store the new one first', () async {
    final vault = MemoryVault({Api.refreshKey: 'refresh0'});
    final s = FakeServer({
      'POST /v1/auth/refresh': (Call c) => Future.delayed(const Duration(milliseconds: 5), () => session(person('X'))),
      'GET /v1/a': (Call c) => c.token == 'Bearer access1' ? {'ok': true} : const Reply(401),
    });
    final a = api(s, vault);
    await Future.wait([a.get('/v1/a'), a.get('/v1/a'), a.get('/v1/a')]);
    expect(s.to('POST /v1/auth/refresh'), hasLength(1));
    expect(vault.data[Api.refreshKey], 'refresh1');
  });
  test('files come from the address the app uses, even if the link names another', () async {
    final s = FakeServer({'GET /v1/files/f1': (Call c) => {'a': 1}}), to = File('${Directory.systemTemp.path}/api-test-file');
    await api(s, MemoryVault()).download('http://localhost:9/v1/files/f1?exp=5&sig=ab', to);
    expect(s.to('GET /v1/files/f1?exp=5&sig=ab').single.token, isNull);
    expect(to.readAsStringSync(), '{"a":1}');
    to.deleteSync();
  });
  test('no signal keeps the session, a refusal from the server ends it', () async {
    var up = false, out = 0;
    final vault = MemoryVault({Api.refreshKey: 'refresh0'});
    final a = api(FakeServer({'POST /v1/auth/refresh': (Call c) => up ? const Reply(401) : throw NoSignal()}), vault)..onSignedOut = () => out++;
    await expectLater(a.get('/v1/a'), throwsA(isA<ApiError>().having((e) => e.offline, 'offline', true)));
    expect((vault.data[Api.refreshKey], out), ('refresh0', 0));
    up = true;
    await expectLater(a.get('/v1/a'), throwsA(isA<ApiError>()));
    expect((vault.data[Api.refreshKey], out), (null, 1));
  });
  test('reads repeat after a failure, writes never do', () async {
    var n = 0;
    final s = FakeServer({'GET /v1/a': (Call c) => ++n < 3 ? const Reply(503) : {'n': n}, 'POST /v1/a': const Reply(503)}), a = api(s, MemoryVault());
    expect(await a.get('/v1/a'), {'n': 3});
    await expectLater(a.post('/v1/a'), throwsA(isA<ApiError>()));
    expect(s.to('POST /v1/a'), hasLength(1));
  });
  test('shows the message the server wrote', () async {
    final a = api(FakeServer({'POST /v1/a': const Reply(400, {'error': {'code': 'x', 'message': 'Choose a county'}})}), MemoryVault());
    await expectLater(a.post('/v1/a'), throwsA(isA<ApiError>().having((e) => '$e', 'text', 'Choose a county')));
  });
  test('formats money and dates without moving the day', () {
    expect((money(1395), money(1234.5), money(-2), money(0, cents: true)), ('\$1,395', '\$1,234.50', '-\$2', '\$0.00'));
    expect((day('2027-01-18'), monthOf('2026-12'), plural(1, 'day'), plural(1200, 'day')), ('January 18, 2027', 'December 2026', '1 day', '1,200 days'));
    expect((amount('\$1,234.50'), amount(''), amount('-3'), amount('abc')), (1234.5, null, null, null));
  });
  test('today is the date in Nebraska, through daylight time', () {
    String at(String utc) => today(DateTime.parse(utc));
    expect((at('2026-12-26T05:59:00Z'), at('2026-12-26T06:00:00Z')), ('2026-12-25', '2026-12-26'));
    expect((at('2026-07-04T04:59:00Z'), at('2026-07-04T05:00:00Z')), ('2026-07-03', '2026-07-04'));
    // Clocks change on March 8 and November 1 in 2026.
    expect((at('2026-03-08T05:59:00Z'), at('2026-03-09T05:00:00Z')), ('2026-03-07', '2026-03-09'));
    expect((at('2026-11-01T05:00:00Z'), at('2026-11-02T05:59:00Z')), ('2026-11-01', '2026-11-01'));
  });
}

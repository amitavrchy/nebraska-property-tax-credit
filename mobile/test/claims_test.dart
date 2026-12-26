import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:nebraska_property_tax_credit/app.dart';
import 'package:nebraska_property_tax_credit/data.dart';
import 'package:nebraska_property_tax_credit/kit/api.dart';
import 'package:nebraska_property_tax_credit/kit/files.dart';
import 'package:nebraska_property_tax_credit/kit/session.dart';

import 'fake.dart';

final rules = {'taxYears': [{'year': 2023, 'schoolRate': .3, 'collegeRate': .55, 'status': 'published'}, {'year': 2025, 'schoolRate': null, 'collegeRate': 1, 'status': 'published'}], 'fees': {'filingCents': 1900}, 'lookupTool': 'https://example.com'};
Map<String, Object?> filing([Map<String, Object?> over = const {}]) => {'id': 'f1', 'taxYear': 2023, 'formType': 'PTCX', 'taxpayerName': 'Joe Pear', 'status': 'draft', 'clientId': null, 'originalFiledOn': '2024-04-10', 'claimBy': '2027-04-10', 'submittedOn': null, 'formFileId': null, 'paidAt': null, 'daysLeft': 105, 'disclaimer': 'Estimate only.', 'schoolCredit': 900, 'collegeCredit': 495, 'totalCredit': 1395, 'window': {'claimBy': '2027-04-10', 'open': true, 'formAvailable': true, 'note': ''}, 'taxpayer': {'firstName': 'Joe', 'lastName': 'Pear', 'address': '1 St', 'city': 'Omaha', 'state': 'NE', 'zip': '68102'}, 'lines': [{'propertyTaxYear': 2022, 'countyNumber': 28, 'parcelId': '123456789', 'schoolTax': 3000, 'collegeTax': 900}], ...over};
Map<String, Object> base([Map<String, Object> more = const {}]) => {'GET /v1/rules': rules, 'GET /v1/counties': [{'number': 28, 'name': 'Douglas'}, {'number': 55, 'name': 'Lancaster'}], 'POST /v1/auth/refresh': session(person('HOMEOWNER')), 'GET /v1/filings': {'items': [filing()], 'total': 1}, 'GET /v1/filings/f1': filing(), 'POST /v1/estimates': {'years': [{'totalCredit': 1395, 'window': filing()['window']}]}, ...more};

Future<FakeServer> start(WidgetTester t, Map<String, Object> routes, {bool signedIn = true, String? photo, List<String>? shared, MemoryVault? vault}) async {
  tallPhone(t);
  final s = FakeServer(routes), v = vault ?? MemoryVault(signedIn ? {Api.refreshKey: 'refresh0', 'user': '{"id":"u1","name":"Ada Lee","role":"HOMEOWNER"}'} : {});
  await t.pumpWidget(ProviderScope(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api('http://api.test', v, client: s.client, wait: Duration.zero)), takePhotoProvider.overrideWithValue((_) async => photo), sharePdfProvider.overrideWithValue((_, url, name) async => shared?.add('$name $url'))], child: const TaxApp()));
  await t.pumpAndSettle();
  return s;
}

void main() {
  test('checks parcels by county and follows the claim year', () {
    expect(Line(county: 55, parcel: '123456789', school: '1', college: '1').check(true).keys, ['parcel']);
    expect(Line(county: 55, parcel: '17-12-345-678-000', college: '1').check(false), isEmpty);
    final d = Draft()..moveTo(2025);
    expect(d.lines.single.year, '2024');
    d.read({'propertyTaxYear': 2022, 'countyNumber': 28, 'parcelId': '987654321', 'schoolTax': 2400.5, 'collegeTax': 210}, [2023, 2025]);
    expect((d.year, d.lines.single.county, d.lines.single.school, d.lines.single.college), (2023, 28, '2400.5', '210'));
    expect((wholeDollars(495.5), wholeDollars(.49)), (496, 0));
  });
  testWidgets('estimates before sign-up and never offers a school credit for 2025', (t) async {
    await start(t, base(), signedIn: false);
    await t.enterText(find.bySemanticsLabel('School district tax'), '3000');
    await t.enterText(find.bySemanticsLabel('Community college tax'), '900');
    await t.pump();
    expect(find.text('\$1,395'), findsOneWidget);
    await t.tap(find.text('2023').last);
    await t.pumpAndSettle();
    await t.tap(find.text('2025').last);
    await t.pumpAndSettle();
    expect(find.text('Already off your bill'), findsOneWidget);
    expect(find.text('\$900'), findsOneWidget);
    await t.tap(find.text('Start my 2025 claim'));
    await t.pumpAndSettle();
    expect(find.text('Create your account'), findsOneWidget);
  });
  testWidgets('marks what is missing and sends nothing', (t) async {
    final s = await start(t, base());
    await t.tap(find.text('My claims'));
    await t.pumpAndSettle();
    await t.tap(find.text('New claim'));
    await t.pumpAndSettle();
    await t.tap(find.text('Save this claim'));
    await t.pumpAndSettle();
    expect(find.text('Choose a county'), findsOneWidget);
    expect(find.text('Enter a street address'), findsOneWidget);
    expect(s.to('POST /v1/filings'), isEmpty);
  });
  testWidgets('a half-typed claim comes back after the phone closed the app', (t) async {
    final v = MemoryVault({Api.refreshKey: 'refresh0', 'user': '{"id":"u1","name":"Ada Lee","role":"HOMEOWNER"}'});
    for (final again in [false, true]) {
      await start(t, base(), vault: v);
      await t.tap(find.text('My claims'));
      await t.pumpAndSettle();
      await t.tap(find.text('New claim'));
      await t.pumpAndSettle();
      if (!again) {
        await t.enterText(find.widgetWithText(TextField, 'Last name'), 'Pear');
        await t.pump(const Duration(seconds: 1));
        await t.pumpWidget(const SizedBox());
      }
    }
    expect(find.widgetWithText(TextField, 'Pear'), findsOneWidget);
  });
  testWidgets('asks for payment first, then makes the form and records the mailing', (t) async {
    final shared = <String>[];
    var f = filing();
    final s = await start(t, base({
      'GET /v1/filings/f1': (Call _) => f,
      'POST /v1/filings/f1/form': (Call _) => {'url': 'http://files/f', 'filing': f = filing({'paidAt': '2026-12-26T00:00:00Z', 'formFileId': 'x', 'status': 'ready'})},
      'PATCH /v1/filings/f1/status': (Call c) => f = filing({'paidAt': 'x', 'formFileId': 'x', 'status': 'submitted', 'submittedOn': (c.body as Map)['submittedOn']}),
    }), shared: shared);
    await t.tap(find.text('My claims'));
    await t.pumpAndSettle();
    await t.tap(find.text('Joe Pear'));
    await t.pumpAndSettle();
    expect(find.text('Continue to payment'), findsOneWidget);
    expect(find.textContaining('You pay \$19 once'), findsOneWidget);
    f = filing({'paidAt': '2026-12-26T00:00:00Z'});
    await t.fling(find.text('Estimated total'), const Offset(0, 1600), 3000);
    await t.pumpAndSettle();
    await t.tap(find.text('Fill in the form'));
    await t.pumpAndSettle();
    expect(shared, ['Form-PTCX-2023.pdf http://files/f']);
    await t.tap(find.text('I mailed it'));
    await t.pumpAndSettle();
    expect(s.to('PATCH /v1/filings/f1/status').single.body, containsPair('status', 'submitted'));
    expect(find.text('Sent, waiting on the state'), findsOneWidget);
  });
  testWidgets('works at twice the text size', (t) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await start(t, base());
    await t.tap(find.text('My claims'));
    await t.pumpAndSettle();
    await t.tap(find.text('Joe Pear'));
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  });
}

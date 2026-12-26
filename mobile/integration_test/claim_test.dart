// Runs the real app on a phone or emulator against a local API with demo data:
//   flutter test integration_test --dart-define=STATEMENT_URL=http://10.0.2.2:8099/stmt.png
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:nebraska_property_tax_credit/app.dart';
import 'package:nebraska_property_tax_credit/kit/api.dart';
import 'package:nebraska_property_tax_credit/kit/files.dart';
import 'package:nebraska_property_tax_credit/kit/session.dart';

const _statement = String.fromEnvironment('STATEMENT_URL');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('signs in, photographs a statement, saves and deletes a claim', (t) async {
    Future<void> until(Finder f, {int seconds = 20}) async {
      for (var i = 0; i < seconds * 5 && f.evaluate().isEmpty; i++) {
        await t.pump(const Duration(milliseconds: 200));
      }
      if (f.evaluate().isEmpty) debugPrint('ON SCREEN ${[for (final w in t.widgetList<Text>(find.byType(Text))) w.data ?? w.textSpan?.toPlainText()].join(' | ')}');
      expect(f, findsWidgets);
    }

    Future<void> shot(String name) async {
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 600));
      debugPrint('SHOT $name');
      await Future<void>.delayed(const Duration(milliseconds: 1500));
    }

    Future<void> press(Finder f) async {
      // A focused text box pulls the page back to itself.
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 300));
      await t.ensureVisible(f);
      await t.pump(const Duration(milliseconds: 400));
      await t.tap(f);
      await t.pump(const Duration(milliseconds: 500));
    }

    Finder box(String label) => find.widgetWithText(TextField, label);
    Future<void> type(String label, String v) async {
      await t.ensureVisible(box(label));
      await t.enterText(box(label), v);
    }

    Future<void> choose(String label, String v) async {
      await press(find.ancestor(of: find.text(label), matching: find.byWidgetPredicate((w) => w is DropdownButtonFormField)).first);
      await press(find.text(v).last);
    }

    final vault = MemoryVault(), statement = File('${Directory.systemTemp.path}/statement.png');
    if (_statement.isNotEmpty) {
      final r = await (await HttpClient().getUrl(Uri.parse(_statement))).close();
      await r.pipe(statement.openWrite());
    }
    await t.pumpWidget(ProviderScope(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api(defaultApiUrl(3001), vault)), takePhotoProvider.overrideWithValue((_) async => _statement.isEmpty ? null : statement.path)], child: const TaxApp()));
    await until(find.text('Start my 2023 claim'));
    await press(find.text('My claims'));
    await type('Email', 'owner@demo.test');
    await type('Password', 'demo-password-1');
    await press(find.widgetWithText(FilledButton, 'Sign in'));
    await until(find.text('New claim'));
    await until(find.textContaining('\$'));
    await shot('claims');
    await press(find.text('New claim'));
    await until(find.text('The property'));
    await choose('Is your 2023 return filed?', 'Yes');
    await press(find.text('Date it was filed'));
    await press(find.text('OK'));
    if (_statement.isNotEmpty) {
      await press(find.text('Take a photo'));
      await until(find.textContaining('We filled in what we could read'), seconds: 40);
    } else {
      // Near the top of the list: names further down are only built once the list scrolls.
      await choose('County', 'Adams');
      await type('Parcel ID', '1234567890');
      await type('School district tax paid in 2023', '2400');
      await type('Community college tax paid in 2023', '210');
    }
    await until(find.text('Estimated credit'));
    await shot('scan');
    final last = 'Test${DateTime.now().millisecondsSinceEpoch % 100000}';
    for (final (k, v) in [('First name and initial', 'Pat'), ('Last name', last), ('Mailing address', '1 Main St'), ('City', 'Omaha'), ('ZIP code', '68102')]) {
      await type(k, v);
    }
    await press(find.text('Save this claim'));
    // The sample statement is for 2024 taxes, which were paid in 2025.
    await until(find.text('${_statement.isEmpty ? 2023 : 2025} claim for Pat $last'));
    await until(find.text('Continue to payment'));
    await shot('claim');
    // The rest of the page is only built once it scrolls into view.
    await t.scrollUntilVisible(find.text('Delete this claim'), 300, scrollable: find.byType(Scrollable).last);
    await press(find.text('Delete this claim'));
    await press(find.text('Delete claim'));
    await until(find.text('New claim'));
    await t.pump(const Duration(seconds: 1));
    expect(find.text('Pat $last'), findsNothing);
    await press(find.text('Homestead'));
    await until(find.text('Check my answers'));
    await choose('Which fits you or your spouse?', 'Veteran, 100% service-connected disability');
    await choose('Do you own this home and live in it?', 'Yes');
    await press(find.text('Check my answers'));
    await until(find.text('You may well qualify'));
    await shot('homestead');
    await press(find.text('Account'));
    await press(find.text('Sign out'));
    await until(find.textContaining('Sign in to save claims'));
    expect(vault.data, isEmpty);
    await press(find.text('My claims'));
    await until(find.text('Open as a homeowner'));
    await press(find.text('Open as a homeowner'));
    await until(find.text('New claim'));
  });
}

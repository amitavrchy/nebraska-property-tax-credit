import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'kit/api.dart';
import 'kit/session.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    for (final f in ['Bitter', 'PublicSans']) {
      yield LicenseEntryWithLineBreaks([f], await rootBundle.loadString('assets/fonts/OFL-$f.txt'));
    }
  });
  runApp(ProviderScope(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api(defaultApiUrl(3001), SecureVault()))], child: const TaxApp()));
}

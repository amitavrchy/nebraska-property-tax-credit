import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'kit/account.dart';
import 'kit/session.dart';
import 'kit/ui.dart';
import 'screens/claim.dart';
import 'screens/claim_form.dart';
import 'screens/claims.dart';
import 'screens/estimate.dart';
import 'screens/homestead.dart';
import 'screens/profile.dart';

const look = Look(ink: Color(0xFF1B2B2A), muted: Color(0xFF566563), ground: Colors.white, surface: Colors.white, line: Color(0xFFD5DDD6), lineStrong: Color(0xFF8D9C97), action: Color(0xFF1C4A3F), onAction: Colors.white, link: Color(0xFF1C5C4C), bar: Color(0xFF1C4A3F), good: Color(0xFF2E7A3C), goodSoft: Color(0xFFE6F2E2), warn: Color(0xFF9A6A00), warnSoft: Color(0xFFFDF4D3), bad: Color(0xFFA92A20), badSoft: Color(0xFFFBE9E6), info: Color(0xFF33758F), infoSoft: Color(0xFFE5F1F6), radius: 4, headFont: 'Bitter');

/// County plat books tint each parcel. The app uses the same four tints to tell parcels and rows apart.
const plat = [Color(0xFFF4D35E), Color(0xFFB9D8A8), Color(0xFFF2B8B0), Color(0xFFBCD9E6)];

final routerProvider = Provider<GoRouter>((ref) {
  final changed = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => changed.value++);
  final r = GoRouter(
    initialLocation: '/estimate',
    refreshListenable: changed,
    redirect: (_, s) {
      final now = ref.read(sessionProvider), at = s.matchedLocation;
      if (now is SignedIn && now.user.mustChangePassword) return at == '/password' ? null : '/password';
      if (now is! SignedIn && (at == '/password' || (at.startsWith('/claims/') && at != '/claims/new'))) return '/claims';
      return null;
    },
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => Scaffold(
          body: shell,
          bottomNavigationBar: NavigationBar(selectedIndex: shell.currentIndex, onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex), destinations: const [
            NavigationDestination(icon: Icon(Icons.calculate_outlined), label: 'Estimate'),
            NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Homestead'),
            NavigationDestination(icon: Icon(Icons.description_outlined), label: 'My claims'),
            NavigationDestination(icon: Icon(Icons.person_outline), label: 'Account'),
          ]),
        ),
        branches: [
          StatefulShellBranch(routes: [GoRoute(path: '/estimate', builder: (_, _) => const EstimatePage())]),
          StatefulShellBranch(routes: [GoRoute(path: '/homestead', builder: (_, _) => const HomesteadPage())]),
          StatefulShellBranch(routes: [GoRoute(path: '/claims', builder: (_, _) => const ClaimsPage())]),
          StatefulShellBranch(routes: [GoRoute(path: '/account', builder: (_, _) => const ProfilePage())]),
        ],
      ),
      GoRoute(path: '/claims/new', builder: (_, _) => const ClaimFormPage()),
      GoRoute(path: '/claims/:id', builder: (_, s) => ClaimPage(s.pathParameters['id']!)),
      GoRoute(path: '/claims/:id/edit', builder: (_, s) => ClaimFormPage(id: s.pathParameters['id'])),
      GoRoute(path: '/password', builder: (_, _) => PasswordPage(forced: switch (ref.read(sessionProvider)) { SignedIn(:final user) => user.mustChangePassword, _ => false })),
    ],
  );
  ref.onDispose(() {
    r.dispose();
    changed.dispose();
  });
  return r;
});

class TaxApp extends ConsumerWidget {
  const TaxApp({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => MaterialApp.router(title: 'Nebraska Property Tax Credit', debugShowCheckedModeBanner: false, theme: themeFor(look, 'PublicSans'), routerConfig: ref.watch(routerProvider));
}

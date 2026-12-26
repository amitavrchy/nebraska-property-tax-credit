import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../kit/api.dart';
import '../kit/session.dart';
import '../kit/ui.dart';

class ProfilePage extends ConsumerWidget {
  const ProfilePage({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    Future<void> remove() async {
      final c = TextEditingController();
      final sure = await sheet<bool>(context, 'Delete your account?', (c2) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [const Text('Your claims, statements and forms are removed for good. Enter your password to go on.'), TextBox('Password', c, secret: true), FilledButton(style: FilledButton.styleFrom(backgroundColor: context.look.bad), onPressed: () => Navigator.pop(c2, true), child: const Text('Delete everything'))]));
      final password = c.text;
      if (sure != true) return;
      final Api api = ref.read(apiProvider);
      await api.post('/v1/account/delete', {'password': password});
      await ref.read(sessionProvider.notifier).signOut();
      if (context.mounted) toast(context, 'Your account is deleted.');
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: PageBody(children: [
        if (s is SignedIn) ...[
          Text(s.user.name, style: context.text.titleLarge),
          Text(s.user.email ?? ''),
          OutlinedButton(onPressed: () => context.push('/password'), child: const Text('Change password')),
          WorkButton('Sign out', primary: false, onPressed: ref.read(sessionProvider.notifier).signOut),
          if (s.user.role == 'HOMEOWNER') TextButton(style: TextButton.styleFrom(foregroundColor: context.look.bad), onPressed: () => remove().catchError((Object e) => context.mounted ? toast(context, messageOf(e)) : null), child: const Text('Delete my account')),
        ] else ...[const Text('Sign in to save claims and get your filled form.'), FilledButton(onPressed: () => context.go('/claims'), child: const Text('Sign in or create an account'))],
        const Divider(),
        const Text('We never ask for your Social Security number, and we never sell your information.'),
        TextButton(onPressed: () => showLicensePage(context: context), child: const Text('Open-source licences')),
      ]),
    );
  }
}

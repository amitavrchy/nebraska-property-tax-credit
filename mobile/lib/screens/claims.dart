import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../data.dart';
import '../kit/account.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';

class ClaimsPage extends ConsumerWidget {
  const ClaimsPage({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    if (s is! SignedIn) return s is Starting ? const Scaffold() : SignInPage(registerAs: 'HOMEOWNER', demoRoles: const ['HOMEOWNER'], head: Text('Keep your claims in one place', style: context.text.headlineMedium));
    return Scaffold(
      appBar: AppBar(title: const Text('My claims')),
      body: Loaded(ref.watch(filingsProvider), retry: () => ref.invalidate(filingsProvider), builder: (r) => PageBody(gap: 12, onRefresh: () async {
            ref.invalidate(filingsProvider);
            await ref.read(filingsProvider.future);
          }, children: [
            if (s.user.role == 'CPA') const Notice('Clients, spreadsheet import and batch forms are on the website.'),
            if (r.$1.isEmpty) ...[Text('No claims yet', style: context.text.titleLarge), const Text('Have your paid property tax statement ready. A photo of it fills in most of the claim.')],
            FilledButton.icon(onPressed: () => context.push('/claims/new'), icon: const Icon(Icons.add), label: const Text('New claim')),
            for (final f in r.$1) ClaimTile(f),
            if (r.$2 > r.$1.length) Text('Showing the latest ${r.$1.length} of ${r.$2}. The website lists them all.', style: context.text.bodySmall),
          ])),
    );
  }
}

class ClaimTile extends StatelessWidget {
  const ClaimTile(this.f, {super.key});
  final Filing f;
  @override
  Widget build(BuildContext context) {
    final (tone, label) = f.label;
    final r = BorderRadius.circular(context.look.radius);
    return Material(
      color: context.look.surface,
      shape: RoundedRectangleBorder(borderRadius: r, side: BorderSide(color: context.look.line)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push('/claims/${f.id}'),
        child: IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(width: 76, color: plat[f.year % 4], alignment: Alignment.center, child: Text('${f.year}', style: context.text.titleLarge)),
            Expanded(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 4, children: [Text(f.name, style: context.text.titleMedium), StatusText(label, tone), DeadlineText(f)]))),
            Padding(padding: const EdgeInsets.all(14), child: Text(money(f.total), style: context.text.titleMedium)),
          ]),
        ),
      ),
    );
  }
}

class DeadlineText extends StatelessWidget {
  const DeadlineText(this.f, {super.key});
  final Filing f;
  @override
  Widget build(BuildContext context) {
    final n = f.daysLeft;
    if (!f.editable || f.claimBy == null || n == null) return const SizedBox.shrink();
    return Text(n < 0 ? 'Closed on ${day(f.claimBy!)}' : 'Mail by ${day(f.claimBy!)}, ${n == 0 ? 'today' : '${plural(n, 'day')} left'}', style: context.text.bodySmall!.copyWith(color: n <= 30 ? context.look.bad : null, fontWeight: n <= 30 ? FontWeight.w700 : null));
  }
}

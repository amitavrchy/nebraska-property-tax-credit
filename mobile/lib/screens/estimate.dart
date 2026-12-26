import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../data.dart';
import '../kit/format.dart';
import '../kit/ui.dart';

/// The calculator looks like the tax statement people hold in their hand: every line, with the two that pay back marked.
class EstimatePage extends ConsumerStatefulWidget {
  const EstimatePage({super.key});
  @override
  ConsumerState<EstimatePage> createState() => _EstimatePageState();
}

class _EstimatePageState extends ConsumerState<EstimatePage> {
  final school = TextEditingController(text: '2400'), college = TextEditingController(text: '210');
  int year = 2023;
  @override
  void dispose() {
    school.dispose();
    college.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Property Tax Credit')),
        body: Loaded(ref.watch(rulesProvider), retry: () => ref.invalidate(rulesProvider), builder: (rules) {
          final years = rules.years.where((y) => y.published).toList(), y = years.firstWhere((y) => y.year == year, orElse: () => years.first);
          final s = wholeDollars(wholeDollars(amount(school.text) ?? 0) * (y.school ?? 0)), c = wholeDollars(wholeDollars(amount(college.text) ?? 0) * y.college);
          final bold = context.text.bodyLarge!.copyWith(fontWeight: FontWeight.w700);
          Widget row(Color? tint, String name, String note, Widget end) => Container(color: tint, padding: const EdgeInsets.fromLTRB(16, 10, 12, 10), child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(name, style: bold), Text(note, style: context.text.bodySmall!.copyWith(color: context.look.ink))])), const SizedBox(width: 12), end]));
          Widget box(TextEditingController k, String label) => SizedBox(width: 132, child: Semantics(label: label, child: TextField(controller: k, textAlign: TextAlign.right, keyboardType: const TextInputType.numberWithOptions(decimal: true), onChanged: (_) => setState(() {}), decoration: const InputDecoration(prefixText: '\$ ', isDense: true))));
          return PageBody(children: [
            Text('Part of your Nebraska property tax comes back', style: context.text.headlineMedium),
            const Text('Copy two lines from your tax statement. The credit has to be claimed, and each year has a deadline.'),
            Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(border: Border.all(color: context.look.ink, width: 1.5), borderRadius: BorderRadius.circular(context.look.radius)),
              child: Column(children: [
                Padding(padding: const EdgeInsets.all(12), child: Choice('Taxes paid in', y.year, [for (final x in years) (x.year, '${x.year}')], (v) => setState(() => year = v!))),
                Padding(padding: const EdgeInsets.fromLTRB(16, 2, 16, 12), child: Row(children: [Expanded(child: Text('County, city, fire and others', style: TextStyle(color: context.look.muted))), Text('No credit', style: TextStyle(color: context.look.muted))])),
                if (y.school != null) row(plat[0], 'School district', '${percent(y.school!)} comes back', box(school, 'School district tax')) else Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: Row(children: [Expanded(child: Text('School district', style: TextStyle(color: context.look.muted))), Text('Already off your bill', style: TextStyle(color: context.look.muted))])),
                row(plat[1], 'Community college', '${percent(y.college)} comes back', box(college, 'Community college tax')),
                Semantics(liveRegion: true, child: Padding(padding: const EdgeInsets.all(16), child: Row(children: [Expanded(child: Text('Estimated credit', style: context.text.titleMedium)), Text(money(s + c), style: context.text.headlineMedium)]))),
              ]),
            ),
            FilledButton(onPressed: () {
              ref.read(startProvider.notifier).set(Draft(year: y.year, lines: [Line(year: '${y.year - 1}', school: y.school == null ? '' : school.text, college: college.text)]));
              context.push('/claims/new');
            }, child: Text('Start my ${y.year} claim')),
            Text('An estimate until the Nebraska Department of Revenue decides. This is a private service, not part of the State of Nebraska. The state\'s forms are free at revenue.nebraska.gov.', style: context.text.bodySmall),
          ]);
        }),
      );
}

/// Carries the estimate into a new claim, through sign-up if needed.
final startProvider = NotifierProvider<Start, Draft?>(Start.new);

class Start extends Notifier<Draft?> {
  @override
  Draft? build() => null;
  void set(Draft? d) => state = d;
}

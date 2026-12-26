import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/files.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import 'claims.dart';

class ClaimPage extends ConsumerStatefulWidget {
  const ClaimPage(this.id, {super.key});
  final String id;
  @override
  ConsumerState<ClaimPage> createState() => _ClaimPageState();
}

class _ClaimPageState extends ConsumerState<ClaimPage> {
  late final life = AppLifecycleListener(onResume: () {
    // Back from paying in the browser.
    if (paying) ref.read(filingProvider(widget.id).notifier).reload().ignore();
  });
  bool paying = false;
  Object? error;
  String sentOn = today();
  FilingNotifier get claim => ref.read(filingProvider(widget.id).notifier);
  void fail(Object? e) => setState(() => error = e);
  @override
  void initState() {
    super.initState();
    life;
  }

  @override
  void dispose() {
    life.dispose();
    super.dispose();
  }

  Future<void> form(Filing f) async => ref.read(sharePdfProvider)(ref.read(apiProvider), await claim.makeForm(), 'Form-${f.form}-${f.year}.pdf');
  Future<void> pay() async {
    final url = Uri.parse(await claim.checkout());
    setState(() => paying = true);
    if (!await launchUrl(url, mode: LaunchMode.externalApplication)) throw ApiError(0, 'The payment page could not be opened.');
  }

  Future<void> remove() async {
    if (!await confirm(context, 'Delete this claim?', 'The answers and any form made from them are removed for good.', 'Delete claim', no: 'Keep it')) return;
    await ref.read(apiProvider).delete('/v1/filings/${widget.id}');
    ref.invalidate(filingsProvider);
    if (mounted) context.pop();
  }

  Widget step(int n, int at, bool done, String title, List<Widget> body) {
    final k = context.look, now = n == at && !done;
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(width: 30, height: 30, alignment: Alignment.center, decoration: BoxDecoration(color: done || n < at ? k.good : now ? k.action : k.surface, border: Border.all(color: done || n < at ? k.good : now ? k.action : k.lineStrong)), child: done || n < at ? const Icon(Icons.check, size: 18, color: Colors.white, semanticLabel: 'Done') : Text('$n', style: TextStyle(fontWeight: FontWeight.w700, color: now ? Colors.white : k.muted))),
      const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 10, children: [Padding(padding: const EdgeInsets.only(top: 3), child: Text(title, style: context.text.titleMedium)), ...body])),
    ]);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Claim')),
        body: Loaded(ref.watch(filingProvider(widget.id)), retry: () => ref.invalidate(filingProvider(widget.id)), builder: (f) {
          final (tone, label) = f.label;
          final ptcx = f.form == 'PTCX', at = !f.hasForm ? 1 : !f.sent ? 2 : 3, accepted = f.status == 'accepted';
          final fee = ref.watch(rulesProvider).value?.fee, counties = ref.watch(countiesProvider).value ?? const <(int, String)>[];
          Widget fact(String k, String v) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: Text(k, style: TextStyle(color: context.look.muted))), const SizedBox(width: 12), Flexible(child: Text(v, textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w600)))]);
          return PageBody(onRefresh: claim.reload, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 6, children: [Text('${f.year} claim for ${f.name}', style: context.text.headlineMedium), StatusText(label, tone), DeadlineText(f)]),
            if (paying && !f.paid && f.needsPay) Notice('Waiting for the payment to be confirmed. This usually takes a few seconds.', action: OutlinedButton(onPressed: () => claim.reload().catchError(fail), child: const Text('Check again'))),
            if (f.closed) Notice(f.window.note, tone: Tone.bad, title: 'The deadline has passed') else if (!f.window.ready) Notice(f.window.note, tone: Tone.warn),
            Box(child: Column(spacing: 8, children: [fact('School credit', money(f.schoolCredit)), fact('College credit', money(f.collegeCredit)), const Divider(), Row(children: [Expanded(child: Text('Estimated total', style: context.text.titleMedium)), Text(money(f.total), style: context.text.titleLarge)])])),
            Problem(error),
            if (!f.closed && f.window.ready) ...[
              step(1, at, accepted, 'Get the filled form', f.needsPay
                  ? [Text('We fill in the state\'s Form ${f.form} with your answers. The form itself is free from the state. You pay ${fee == null ? 'one fee' : money(fee / 100)} once for having it checked and filled in.'), WorkButton('Continue to payment', enabled: fee != null, onPressed: pay, onError: fail)]
                  : [Text(f.hasForm ? 'Your form is ready. If you edit your answers, get it again.' : 'Everything is in place to make the form.'), WorkButton(f.hasForm ? 'Open the form' : 'Fill in the form', primary: !f.hasForm, icon: Icons.picture_as_pdf_outlined, onPressed: () => form(f), onError: fail)]),
              step(2, at, accepted, ptcx ? 'Sign it and mail it' : 'File it with the return', [
                if (ptcx) ...[const Text('Write in the Social Security number by hand, sign and date the form, and mail it with copies of the paid tax statements to:'), const SelectableText('Nebraska Department of Revenue\nPO Box 98911\nLincoln, NE 68509-8911', style: TextStyle(fontWeight: FontWeight.w600))] else Text('Send Form PTC together with the ${f.year} Form 1040N. If you file online, copy these numbers into the Form PTC screen.'),
                if (f.hasForm && (f.status == 'ready' || f.status == 'rejected')) ...[DateBox(ptcx ? 'Date you mailed it' : 'Date you filed it', sentOn, (v) => setState(() => sentOn = v!), show: day, last: today()), WorkButton(ptcx ? 'I mailed it' : 'I filed it', onPressed: () => claim.setStatus('submitted', on: sentOn), onError: fail)],
                if (f.sentOn != null) Text('Sent on ${day(f.sentOn!)}.'),
              ]),
              step(3, at, accepted, 'Hear back from the state', switch (f.status) {
                'submitted' => [const Text('When the state answers, record it here.'), WorkButton('They paid it', primary: false, onPressed: () => claim.setStatus('accepted'), onError: fail), WorkButton('They sent it back', primary: false, onPressed: () => claim.setStatus('rejected'), onError: fail)],
                'accepted' => [const Text('The state accepted this claim.')],
                'rejected' => [const Text('The state returned this claim. Fix what the letter asks for, then send it again and update step 2.')],
                _ => [const Text('The Department of Revenue sends the refund, or a letter if something is missing.')],
              }),
            ],
            const Divider(),
            Text('What you told us', style: context.text.titleLarge),
            for (final l in f.lines) Box(child: Column(spacing: 6, children: [fact('Parcel', l.parcel), fact('County', counties.where((c) => c.$1 == l.county).firstOrNull?.$2 ?? '${l.county}'), fact('Statement year', l.year), if ((amount(l.school) ?? 0) > 0) fact('School tax', money(amount(l.school)!)), fact('College tax', money(amount(l.college) ?? 0))])),
            fact('Mailing address', '${f.who['address']}, ${f.who['city']}, ${f.who['state']} ${f.who['zip']}'),
            if (f.filedOn != null) fact('${f.year} return filed', day(f.filedOn!)),
            Text(f.disclaimer, style: context.text.bodySmall),
            if (f.editable) OutlinedButton(onPressed: () => context.push('/claims/${f.id}/edit'), child: const Text('Edit answers')),
            if (f.editable && !f.paid) TextButton(style: TextButton.styleFrom(foregroundColor: context.look.bad), onPressed: () => remove().catchError(fail), child: const Text('Delete this claim')),
          ]);
        }),
      );
}

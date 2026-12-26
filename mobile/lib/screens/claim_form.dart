import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../data.dart';
import '../kit/account.dart';
import '../kit/api.dart';
import '../kit/files.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';
import 'estimate.dart';

const _draftKey = 'claim_draft';

class ClaimFormPage extends ConsumerWidget {
  const ClaimFormPage({super.key, this.id});
  final String? id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    if (s is Starting) return const Scaffold();
    if (s is! SignedIn) return SignInPage(registerAs: 'HOMEOWNER', start: true, head: const Text('An account keeps your claim safe while you gather papers.'));
    final rules = ref.watch(rulesProvider), old = id == null ? null : ref.watch(filingProvider(id!));
    return Scaffold(
      appBar: AppBar(title: Text(id == null ? 'New claim' : 'Edit answers')),
      body: Loaded(rules, retry: () => ref.invalidate(rulesProvider), builder: (r) => old == null ? _Form(rules: r) : Loaded(old, retry: () => ref.invalidate(filingProvider(id!)), builder: (f) => _Form(rules: r, filing: f))),
    );
  }
}

class _Form extends ConsumerStatefulWidget {
  const _Form({required this.rules, this.filing});
  final Rules rules;
  final Filing? filing;
  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  late Draft d = widget.filing == null ? ref.read(startProvider) ?? Draft() : Draft.of(widget.filing!);
  final boxes = <String, TextEditingController>{}, scroll = ScrollController();
  Map<String, String> bad = {};
  Object? error;
  (Tone, String)? scan;
  Json? estimate;
  String? estimateError;
  Timer? later;
  int asked = 0;
  bool done = false;
  Api get api => ref.read(apiProvider);
  TaxYear get year => widget.rules.years.firstWhere((y) => y.year == d.year);
  bool get school => year.school != null;

  @override
  void initState() {
    super.initState();
    if (widget.filing == null && ref.read(startProvider) == null) _restore();
    WidgetsBinding.instance.addPostFrameCallback((_) => _estimate());
  }

  /// Phones close apps in the background. A half-typed claim comes back.
  Future<void> _restore() async {
    final s = await api.vault.read(_draftKey);
    if (s == null || !mounted) return;
    try {
      final back = Draft.saved(jsonDecode(s) as Json);
      if (widget.rules.years.any((y) => y.year == back.year)) _replace(back);
    } catch (_) {
      await api.vault.write(_draftKey, null);
    }
  }

  void _replace(Draft next) {
    // Controllers belong to the old values.
    for (final b in boxes.values) {
      b.dispose();
    }
    boxes.clear();
    setState(() => (d = next, bad = {}));
    _changed();
  }

  @override
  void dispose() {
    later?.cancel();
    scroll.dispose();
    for (final b in boxes.values) {
      b.dispose();
    }
    super.dispose();
  }

  void _changed([String? key]) {
    if (key != null && bad.containsKey(key)) setState(() => bad = {...bad}..remove(key));
    later?.cancel();
    later = Timer(const Duration(milliseconds: 500), () {
      _estimate();
      if (widget.filing == null && !done) api.vault.write(_draftKey, jsonEncode(d.save())).ignore();
    });
  }

  Future<void> _estimate() async {
    final ready = d.lines.where((l) => l.check(school).isEmpty).toList(), mine = ++asked;
    if (ready.isEmpty) return setState(() => (estimate = null, estimateError = null));
    try {
      final r = await api.post('/v1/estimates', {'years': [{'taxYear': d.year, if (d.filed == true && d.filedOn != null) 'originalFiledOn': d.filedOn, 'lines': [for (final l in ready) l.toJson(school)]}]}) as Json;
      if (mounted && mine == asked) setState(() => (estimate = (r['years'] as List).first as Json, estimateError = null));
    } catch (e) {
      if (mounted && mine == asked) setState(() => (estimate = null, estimateError = messageOf(e)));
    }
  }

  Future<void> _scan(bool camera) async {
    final path = await ref.read(takePhotoProvider)(camera);
    if (path == null) return;
    setState(() => scan = null);
    var doc = await api.upload('/v1/documents', path, type: 'image/jpeg') as Json;
    for (var i = 0; doc['ocrStatus'] == 'pending' && i < 40 && mounted; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 750));
      doc = await api.get('/v1/documents/${doc['id']}') as Json;
    }
    if (!mounted) return;
    final x = doc['extracted'] as Json?;
    if (doc['ocrStatus'] == 'done' && x != null && x.values.any((v) => v != null)) {
      d.read(x, widget.rules.years.map((y) => y.year));
      _replace(d);
      setState(() => scan = (Tone.good, 'We filled in what we could read. Check each number against your statement.'));
    } else {
      setState(() => scan = (Tone.warn, 'We could not read the amounts. Try a sharper, straight-on photo, or type them below.'));
    }
  }

  Future<void> _save() async {
    setState(() => bad = d.check(school));
    if (bad.isNotEmpty) return;
    final f = widget.filing, r = f == null ? await api.post('/v1/filings', d.toJson(school)) : await api.put('/v1/filings/${f.id}', d.toJson(school));
    done = true;
    later?.cancel();
    if (f == null) {
      await api.vault.write(_draftKey, null);
      ref.read(startProvider.notifier).set(null);
    } else {
      ref.invalidate(filingProvider(f.id));
    }
    ref.invalidate(filingsProvider);
    if (mounted) f == null ? context.pushReplacement('/claims/${(r as Json)['id']}') : context.pop();
  }

  TextEditingController _box(String key, String value) => boxes.putIfAbsent(key, () => TextEditingController(text: value));
  Widget _text(String key, String label, String value, void Function(String) put, {bool money = false, String? hint, TextCapitalization caps = TextCapitalization.none, Iterable<String>? fill, int? max}) => TextBox(label, _box(key, value), money: money, hint: hint, error: bad[key], caps: caps, autofill: fill, max: max, next: TextInputAction.next, onChanged: (v) {
        put(v);
        _changed(key);
      });
  Widget _who(String key, String label, {Iterable<String>? fill, TextCapitalization caps = TextCapitalization.words, int max = 60}) => _text(key, label, d.who[key]!, (v) => d.who[key] = v, fill: fill, caps: caps, max: max);

  @override
  Widget build(BuildContext context) {
    final counties = ref.watch(countiesProvider).value ?? const <(int, String)>[], t = context.text, cpa = switch (ref.read(sessionProvider)) { SignedIn(:final user) => user.role == 'CPA', _ => false }, own = cpa ? null : 1;
    return Column(children: [
      Expanded(
        // A column, not a lazy list, so typed text and errors survive scrolling.
        child: SingleChildScrollView(
          controller: scroll,
          padding: const EdgeInsets.fromLTRB(18, 20, 18, 28),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 16, children: [
                Text('The year', style: t.titleLarge),
                Choice('Taxes paid in', d.year, [for (final y in widget.rules.years) (y.year, '${y.year}')], (v) => setState(() {
                          d.moveTo(v!);
                          _changed();
                        })),
                Choice(cpa ? 'Is the ${d.year} return filed?' : 'Is your ${d.year} return filed?', d.filed, const [(true, 'Yes'), (false, 'No, not yet')], (v) => setState(() {
                          d.filed = v;
                          _changed('filed');
                        }), error: bad['filed']),
                if (d.filed == true) DateBox('Date it was filed', d.filedOn, (v) => setState(() {
                          d.filedOn = v;
                          _changed('filedOn');
                        }), show: day, first: '${d.year + 1}-01-01', last: today(), error: bad['filedOn'], hint: 'This sets your last day to claim.'),
                if (!year.published) Notice('You can save a draft now. Amounts use last year\'s rate until the state publishes the form, usually in late January.', tone: Tone.warn, title: 'The ${d.year} form is not out yet'),
                const Divider(height: 24),
                Text('The property', style: t.titleLarge),
                const Text('Photograph your paid tax statement and we read the amounts for you.'),
                WorkButton('Take a photo', primary: false, icon: Icons.photo_camera_outlined, onPressed: () => _scan(true), onError: (e) => setState(() => scan = e == null ? null : (Tone.bad, messageOf(e)))),
                WorkButton('Choose a photo', primary: false, icon: Icons.photo_library_outlined, onPressed: () => _scan(false), onError: (e) => setState(() => scan = e == null ? null : (Tone.bad, messageOf(e)))),
                if (scan case (final tone, final text)) Notice(text, tone: tone),
                Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => launchUrl(Uri.parse(widget.rules.lookup), mode: LaunchMode.externalApplication), child: const Text('Open the state look-up tool'))),
                for (final (i, l) in d.lines.indexed)
                  Container(
                    key: ObjectKey(l),
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
                    decoration: BoxDecoration(border: Border(top: BorderSide(color: plat[i % 4], width: 8), left: BorderSide(color: context.look.line), right: BorderSide(color: context.look.line), bottom: BorderSide(color: context.look.line))),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
                      if (d.lines.length > 1) Row(children: [Expanded(child: Text('Parcel ${i + 1}', style: t.titleMedium)), TextButton(onPressed: () => _replace(d..lines.removeAt(i)), child: const Text('Remove'))]),
                      Choice('County', l.county, counties, (v) => setState(() {
                          l.county = v;
                          _changed('$i.county');
                        }), error: bad['$i.county']),
                      _text('$i.parcel', 'Parcel ID', l.parcel, (v) => l.parcel = v),
                      Choice('Statement year', l.year, [for (var n = 0; n < 6; n++) ('${d.year - n}', '${d.year - n}')], (v) => setState(() {
                          l.year = v!;
                          _changed();
                        })),
                      if (school) _text('$i.school', 'School district tax paid in ${d.year}', l.school, (v) => l.school = v, money: true, hint: 'Leave out bonds'),
                      _text('$i.college', 'Community college tax paid in ${d.year}', l.college, (v) => l.college = v, money: true, hint: 'Leave out bonds'),
                    ]),
                  ),
                if (!school) Text('The ${d.year} school credit already came off the tax bill, so there is nothing to claim for it here.', style: t.bodySmall),
                OutlinedButton(onPressed: () => _replace(d..lines.add(Line(year: '${d.year - 1}', county: d.lines.last.county))), child: const Text('Add another parcel')),
                const Divider(height: 24),
                Text(cpa ? 'The taxpayer' : 'About you', style: t.titleLarge),
                const Text('Use the name and mailing address from the tax return. We never ask for a Social Security number. You write it on the form by hand.'),
                _who('firstName', 'First name and initial', fill: own == null ? null : const [AutofillHints.givenName]),
                _who('lastName', 'Last name', fill: own == null ? null : const [AutofillHints.familyName]),
                _who('spouseFirstName', 'Spouse first name (joint return)'),
                _who('spouseLastName', 'Spouse last name'),
                _who('address', 'Mailing address', fill: own == null ? null : const [AutofillHints.streetAddressLine1], max: 120),
                _who('city', 'City', fill: own == null ? null : const [AutofillHints.addressCity]),
                _who('state', 'State', caps: TextCapitalization.characters, max: 2),
                _who('zip', 'ZIP code', caps: TextCapitalization.none, max: 10, fill: own == null ? null : const [AutofillHints.postalCode]),
              ]),
            ),
          ),
        ),
      ),
      _Tally(estimate: estimate, error: estimateError, problem: error, bad: bad.length, save: WorkButton(widget.filing == null ? 'Save this claim' : 'Save changes', onPressed: _save, onError: (e) => setState(() => error = e))),
    ]);
  }
}

/// Stays in view so every change shows what it is worth.
class _Tally extends StatelessWidget {
  const _Tally({this.estimate, this.error, this.problem, required this.bad, required this.save});
  final Json? estimate;
  final String? error;
  final Object? problem;
  final int bad;
  final Widget save;
  @override
  Widget build(BuildContext context) {
    final e = estimate, w = e == null ? null : Window(e['window'] as Json);
    return Material(
      elevation: 8,
      color: context.look.surface,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 12),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [
            Semantics(liveRegion: true, child: Row(children: [Expanded(child: Text(e == null ? error ?? 'Fill in one parcel to see the credit' : 'Estimated credit', style: e == null ? context.text.bodySmall : null)), if (e != null) Text(money(e['totalCredit'] as num), style: context.text.titleLarge)])),
            if (w?.claimBy != null) Text(w!.open ? 'Mail Form PTCX by ${day(w.claimBy!)}.' : 'The window closed on ${day(w.claimBy!)}. This claim cannot be made.', style: context.text.bodySmall!.copyWith(color: w.open ? null : context.look.bad)),
            if (bad > 0) Notice('${plural(bad, 'answer')} above ${bad == 1 ? 'needs' : 'need'} another look.', tone: Tone.bad) else if (problem != null) Problem(problem),
            save,
          ]),
        ),
      ),
    );
  }
}

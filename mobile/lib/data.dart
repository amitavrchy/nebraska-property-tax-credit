import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'kit/api.dart';
import 'kit/format.dart';
import 'kit/session.dart';
import 'kit/ui.dart';

class TaxYear {
  TaxYear(Json j) : year = j['year'] as int, school = (j['schoolRate'] as num?)?.toDouble(), college = (j['collegeRate'] as num).toDouble(), published = j['status'] == 'published';
  final int year;

  /// Null when the school credit already came off the tax bill.
  final double? school;
  final double college;
  final bool published;
}

class Rules {
  Rules(Json j) : years = [for (final y in j['taxYears'] as List) TaxYear(y as Json)]..sort((a, b) => b.year - a.year), fee = (j['fees'] as Json)['filingCents'] as int, lookup = j['lookupTool'] as String;
  final List<TaxYear> years;
  final int fee;
  final String lookup;
}

class Window {
  Window(Json j) : claimBy = j['claimBy'] as String?, open = j['open'] == true, ready = j['formAvailable'] == true, note = j['note'] as String? ?? '';
  final String? claimBy;
  final bool open, ready;
  final String note;
}

class Line {
  Line({this.year = '', this.county, this.parcel = '', this.school = '', this.college = ''});
  factory Line.from(Json j) => Line(year: '${j['propertyTaxYear'] ?? ''}', county: j['countyNumber'] as int?, parcel: '${j['parcelId'] ?? ''}', school: _plain(j['schoolTax']), college: _plain(j['collegeTax']));
  String year, parcel, school, college;
  int? county;
  static String _plain(Object? n) => n == null ? '' : n is num && n == n.roundToDouble() ? '${n.round()}' : '$n';
  Json toJson(bool withSchool) => {'propertyTaxYear': int.parse(year), 'countyNumber': county, 'parcelId': parcel.trim(), 'schoolTax': withSchool ? amount(school) : 0, 'collegeTax': amount(college)};
  Map<String, String> check(bool withSchool, [String at = '']) {
    final digits = parcel.replaceAll(RegExp(r'\D'), '');
    return {
      if (county == null) '${at}county': 'Choose a county',
      if (county == 55 ? digits.length != 13 : !RegExp(r'^\d{9,10}$').hasMatch(parcel.replaceAll(RegExp(r'[\s-]'), ''))) '${at}parcel': county == 55 ? 'Lancaster parcel IDs look like 17-12-345-678-000' : 'Enter the 9 or 10 digit parcel ID',
      if (withSchool && amount(school) == null) '${at}school': 'Enter an amount, or 0',
      if (amount(college) == null) '${at}college': 'Enter an amount, or 0',
    };
  }
}

const people = ['firstName', 'lastName', 'spouseFirstName', 'spouseLastName', 'address', 'city', 'state', 'zip'];

/// What a person has typed so far, before it is a claim.
class Draft {
  Draft({this.year = 2023, this.filed, this.filedOn, List<Line>? lines, Map<String, String>? who, this.clientId}) : lines = lines ?? [Line(year: '${year - 1}')], who = {for (final k in people) k: who?[k] ?? (k == 'state' ? 'NE' : '')};
  factory Draft.of(Filing f) => Draft(year: f.year, filed: f.filedOn != null, filedOn: f.filedOn, lines: f.lines, clientId: f.clientId, who: {for (final e in f.who.entries) if (e.value != null) e.key: '${e.value}'});
  factory Draft.saved(Json j) => Draft(year: j['year'] as int, filed: j['filed'] as bool?, filedOn: j['filedOn'] as String?, clientId: j['clientId'] as String?, who: Map<String, String>.from(j['who'] as Map), lines: [for (final l in j['lines'] as List) Line(year: l['year'] as String, county: l['county'] as int?, parcel: l['parcel'] as String, school: l['school'] as String, college: l['college'] as String)]);
  int year;
  bool? filed;
  String? filedOn, clientId;
  List<Line> lines;
  final Map<String, String> who;
  Json save() => {'year': year, 'filed': filed, 'filedOn': filedOn, 'clientId': clientId, 'who': who, 'lines': [for (final l in lines) {'year': l.year, 'county': l.county, 'parcel': l.parcel, 'school': l.school, 'college': l.college}]};
  Json toJson(bool school) => {'taxYear': year, if (filed == true) 'originalFiledOn': filedOn, if (clientId != null) 'clientId': clientId, 'lines': [for (final l in lines) l.toJson(school)], 'taxpayer': {for (final e in who.entries) if (e.value.trim().isNotEmpty) e.key: e.key == 'state' ? e.value.trim().toUpperCase() : e.value.trim()}};

  /// Taxes for 2022 are paid in 2023, so statement years move with the claim year.
  void moveTo(int next) {
    for (final l in lines) {
      if (l.year == '${year - 1}') l.year = '${next - 1}';
    }
    year = next;
    // A return for the new year cannot have been filed before that year ended.
    if (filedOn != null && filedOn!.compareTo('${next + 1}-01-01') < 0) filedOn = null;
  }

  /// Fills the first empty parcel from a scanned statement and takes the claim year from it if nothing was typed yet.
  void read(Json x, Iterable<int> open) {
    final at = lines.indexWhere((l) => l.parcel.isEmpty), found = Line.from(x), claim = (x['propertyTaxYear'] as int? ?? 0) + 1;
    if (lines.every((l) => l.parcel.isEmpty) && open.contains(claim)) moveTo(claim);
    final l = at >= 0 ? lines[at] : Line(year: '${year - 1}');
    if (at < 0) lines.add(l);
    if (found.year.isNotEmpty) l.year = found.year;
    l.county = found.county ?? l.county;
    if (found.parcel.isNotEmpty) l.parcel = found.parcel;
    if (found.school.isNotEmpty) l.school = found.school;
    if (found.college.isNotEmpty) l.college = found.college;
  }

  Map<String, String> check(bool school) {
    String v(String k) => who[k]!.trim();
    return {
      if (filed == null) 'filed': 'Choose one',
      if (filed == true && filedOn == null) 'filedOn': 'Enter the date you filed',
      for (final (i, l) in lines.indexed) ...l.check(school, '$i.'),
      if (v('firstName').isEmpty) 'firstName': 'Enter a first name',
      if (v('lastName').isEmpty) 'lastName': 'Enter a last name',
      if (v('address').length < 3) 'address': 'Enter a street address',
      if (v('city').length < 2) 'city': 'Enter a city',
      if (!RegExp(r'^[A-Za-z]{2}$').hasMatch(v('state'))) 'state': 'Two letters, like NE',
      if (!RegExp(r'^\d{5}(-\d{4})?$').hasMatch(v('zip'))) 'zip': 'Enter a 5-digit ZIP code',
    };
  }
}

class Filing {
  Filing(Json j)
      : id = j['id'] as String, year = j['taxYear'] as int, form = j['formType'] as String, name = j['taxpayerName'] as String, status = j['status'] as String, clientId = j['clientId'] as String?, filedOn = j['originalFiledOn'] as String?, claimBy = j['claimBy'] as String?, sentOn = j['submittedOn'] as String?, hasForm = j['formFileId'] != null, paid = j['paidAt'] != null, daysLeft = j['daysLeft'] as int?, disclaimer = j['disclaimer'] as String? ?? '',
        schoolCredit = j['schoolCredit'] as num, collegeCredit = j['collegeCredit'] as num, total = j['totalCredit'] as num, window = Window(j['window'] as Json), who = j['taxpayer'] as Json, lines = [for (final l in j['lines'] as List) Line.from(l as Json)];
  final String id, form, name, status, disclaimer;
  final String? clientId, filedOn, claimBy, sentOn;
  final int year;
  final int? daysLeft;
  final bool hasForm, paid;
  final num schoolCredit, collegeCredit, total;
  final Window window;
  final Json who;
  final List<Line> lines;
  bool get editable => status == 'draft' || status == 'ready';
  bool get sent => !editable;
  bool get closed => editable && !window.open;
  bool get needsPay => clientId == null && !paid && !hasForm;
  (Tone, String) get label => switch (status) { 'ready' => (Tone.info, 'Form ready to send'), 'submitted' => (Tone.warn, 'Sent, waiting on the state'), 'accepted' => (Tone.good, 'Accepted'), 'rejected' => (Tone.bad, 'Returned by the state'), _ => (Tone.neutral, 'Draft') };
}

/// Same rounding as the state form: 50 cents and up goes to the next dollar.
int wholeDollars(num n) => ((n * 100).round() / 100 + .5).floor();

final rulesProvider = FutureProvider<Rules>((ref) async => Rules(await ref.watch(apiProvider).get('/v1/rules') as Json));
final countiesProvider = FutureProvider<List<(int, String)>>((ref) async => [for (final c in await ref.watch(apiProvider).get('/v1/counties') as List) (c['number'] as int, c['name'] as String)]);
final filingsProvider = FutureProvider.autoDispose<(List<Filing>, int)>((ref) async {
  // A new person signing in on this phone must never see the last person's claims.
  ref.watch(sessionProvider.select((s) => s is SignedIn ? s.user.id : null));
  final r = await ref.watch(apiProvider).get('/v1/filings') as Json;
  return ([for (final f in r['items'] as List) Filing(f as Json)], r['total'] as int);
});
final filingProvider = AsyncNotifierProvider.autoDispose.family<FilingNotifier, Filing, String>(FilingNotifier.new);

class FilingNotifier extends AsyncNotifier<Filing> {
  FilingNotifier(this.id);
  final String id;
  Api get _api => ref.read(apiProvider);
  @override
  Future<Filing> build() async => Filing(await _api.get('/v1/filings/$id') as Json);
  void _put(Json j) {
    state = AsyncData(Filing(j));
    ref.invalidate(filingsProvider);
  }

  Future<void> reload() async => _put(await _api.get('/v1/filings/$id') as Json);

  /// The claim is saved with an absolute result, so asking twice makes the same form.
  Future<String> makeForm() async {
    final r = await _api.post('/v1/filings/$id/form', null, const Duration(seconds: 60)) as Json;
    _put(r['filing'] as Json);
    return r['url'] as String;
  }

  Future<String> checkout() async => (await _api.post('/v1/filings/$id/checkout') as Json)['url'] as String;
  Future<void> setStatus(String s, {String? on}) async => _put(await _api.patch('/v1/filings/$id/status', {'status': s, 'submittedOn': ?on}) as Json);
}

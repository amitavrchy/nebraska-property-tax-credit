import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data.dart';
import '../kit/api.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';

const _who = [('age65', 'I am 65 or older'), ('physical_disability', 'I have a physical disability'), ('developmental_disability', 'I have a developmental disability'), ('veteran_100', 'Veteran, 100% service-connected disability'), ('veteran_nonservice', 'Veteran, disabled by another cause'), ('veteran_spouse', 'Unmarried surviving spouse of a qualifying veteran'), ('veteran_va_home', 'The VA helped pay for my home'), ('none', 'None of these')];
const _noLimits = ['veteran_100', 'veteran_spouse', 'veteran_va_home'];

class HomesteadPage extends ConsumerStatefulWidget {
  const HomesteadPage({super.key});
  @override
  ConsumerState<HomesteadPage> createState() => _HomesteadPageState();
}

class _HomesteadPageState extends ConsumerState<HomesteadPage> {
  String? who, born, status;
  bool? owner;
  int? county;
  final income = TextEditingController(), medical = TextEditingController(), value = TextEditingController(), tax = TextEditingController();
  Map<String, String> bad = {};
  Json? result;
  Object? error;
  @override
  void dispose() {
    for (final c in [income, medical, value, tax]) {
      c.dispose();
    }
    super.dispose();
  }

  void put(VoidCallback f) => setState(() {
        f();
        result = null;
      });
  Future<void> go() async {
    final asks = who != null && who != 'none';
    setState(() => bad = {if (who == null) 'who': 'Choose one', if (asks && owner == null) 'owner': 'Choose one', if (who == 'age65' && born == null) 'born': 'Enter your date of birth'});
    if (bad.isNotEmpty) return;
    final r = await ref.read(apiProvider).post('/v1/homestead/screen', {'category': who, if (who == 'age65') 'birthDate': born, 'filingStatus': ?status, 'householdIncome': ?amount(income.text), 'medicalExpenses': ?amount(medical.text), 'homeValue': ?amount(value.text), 'annualTax': ?amount(tax.text), 'countyNumber': ?county, 'ownerOccupied': ?owner}) as Json;
    if (mounted) setState(() => result = r);
  }

  @override
  Widget build(BuildContext context) {
    final asks = who != null && who != 'none', limits = asks && !_noLimits.contains(who), r = result;
    void typed(String _) => put(() {});
    return Scaffold(
      appBar: AppBar(title: const Text('Homestead exemption check')),
      body: PageBody(children: [
        const Text('This is a separate program that lowers your tax bill. Your answers are not saved and you do not need an account.'),
        Choice('Which fits you or your spouse?', who, _who, (v) => put(() => who = v), error: bad['who']),
        if (asks) Choice('Do you own this home and live in it?', owner, const [(true, 'Yes'), (false, 'No')], (v) => put(() => owner = v), error: bad['owner'], hint: 'From January 1 through August 15'),
        if (who == 'age65') DateBox('Date of birth', born, (v) => put(() => born = v), show: day, last: today(), error: bad['born']),
        if (limits) ...[
          Choice('Household status', status, const [('single', 'Single'), ('joint', 'Married, or relatives who own together')], (v) => put(() => status = v)),
          TextBox('Household income last year', income, money: true, hint: 'Include Social Security. The state counts it.', onChanged: typed),
          TextBox('Medical costs you paid (optional)', medical, money: true, hint: 'The part above 4% of your income is subtracted.', onChanged: typed),
        ],
        if (asks) ...[
          Choice('County', county, ref.watch(countiesProvider).value ?? const <(int, String)>[], (v) => put(() => county = v)),
          TextBox('Assessed value of the home', value, money: true, onChanged: typed),
          TextBox('Yearly tax on it (optional)', tax, money: true, onChanged: typed),
        ],
        Problem(error),
        WorkButton('Check my answers', onPressed: go, onError: (e) => setState(() => error = e)),
        if (r != null) ...[
          Notice(r['nextStep'] as String, title: switch (r['outcome']) { 'likely' => 'You may well qualify', 'unlikely' => 'You probably do not qualify this time', _ => 'A few answers are missing' }, tone: switch (r['outcome']) { 'likely' => Tone.good, 'unlikely' => Tone.neutral, _ => Tone.warn }),
          if (r['estimatedSavings'] != null) Text('Estimated saving: ${money(r['estimatedSavings'] as num)} a year', style: context.text.titleMedium),
          for (final x in [...r['missing'] as List, ...r['reasons'] as List]) Text('\u2022 $x'),
          if (r['outcome'] == 'likely') ...[Text('Applications for ${r['applicationYear']} close on ${day(r['fileBy'] as String)}. Your county assessor has the form.'), OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse('tel:8884755101')), icon: const Icon(Icons.phone_outlined), label: const Text('Call the state helpline'))],
          Text('${r['disclaimer']}${r['preliminary'] == true ? ' Uses the ${r['tableYear']} income table, because the ${r['applicationYear']} table is not out yet.' : ''}', style: context.text.bodySmall),
        ],
      ]),
    );
  }
}

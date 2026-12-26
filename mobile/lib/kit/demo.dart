import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'session.dart';
import 'ui.dart';

/// Buttons that open a made-up account. Shows nothing unless the API says this copy is a demo.
class DemoDoors extends ConsumerStatefulWidget {
  const DemoDoors(this.roles, {super.key});

  /// The roles this phone app has screens for.
  final List<String> roles;
  @override
  ConsumerState<DemoDoors> createState() => _DemoDoorsState();
}

class _DemoDoorsState extends ConsumerState<DemoDoors> {
  List<Json> doors = [];
  Object? error;
  @override
  void initState() {
    super.initState();
    _ask();
  }

  Future<void> _ask() async {
    try {
      final r = await ref.read(apiProvider).get('/v1/demo') as Json;
      if (mounted) setState(() => doors = [for (final a in r['accounts'] as List) if (widget.roles.contains((a as Json)['role'])) a]);
    } catch (_) {
      // Without an answer this is an ordinary sign-in page.
    }
  }

  @override
  Widget build(BuildContext context) => doors.isEmpty
      ? const SizedBox.shrink()
      : Box(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 10, children: [
            Text(Words.of('Look around without an account'), style: context.text.titleMedium),
            Text(Words.of('This is a demo. Every person and record in it is made up.')),
            Problem(error),
            for (final d in doors) WorkButton('${Words.of('Open as')} ${Words.of(d['label'] as String).toLowerCase()}', primary: false, onPressed: () => ref.read(sessionProvider.notifier).demo(d['role'] as String), onError: (e) => setState(() => error = e)),
          ]),
        );
}

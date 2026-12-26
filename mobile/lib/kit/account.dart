import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'demo.dart';
import 'session.dart';
import 'ui.dart';

final _mail = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

/// Sign in, or make an account when [registerAs] is given.
class SignInPage extends ConsumerStatefulWidget {
  const SignInPage({super.key, required this.head, this.registerAs, this.orgLabel, this.start = false, this.demoRoles = const []});
  final Widget head;

  /// The role a new account gets. Without it, only signing in is offered.
  final String? registerAs;
  final String? orgLabel;
  final bool start;
  final List<String> demoRoles;
  @override
  ConsumerState<SignInPage> createState() => _SignInPageState();
}

class _SignInPageState extends ConsumerState<SignInPage> {
  final email = TextEditingController(), password = TextEditingController(), name = TextEditingController(), org = TextEditingController();
  late bool fresh = widget.start && widget.registerAs != null;
  Map<String, String> bad = {};
  Object? error;
  @override
  void dispose() {
    for (final c in [email, password, name, org]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> go() async {
    bad = {
      if (!_mail.hasMatch(email.text.trim())) 'email': 'Enter your email address',
      if (fresh && password.text.length < 10) 'password': 'Use at least 10 characters' else if (password.text.isEmpty) 'password': 'Enter your password',
      if (fresh && name.text.trim().isEmpty) 'name': 'Enter your name',
      if (fresh && widget.orgLabel != null && org.text.trim().length < 2) 'org': 'Enter a name',
    };
    setState(() {});
    if (bad.isNotEmpty) return;
    final s = ref.read(sessionProvider.notifier);
    fresh ? await s.register({'name': name.text.trim(), 'email': email.text.trim(), 'password': password.text, 'role': widget.registerAs, if (widget.orgLabel != null) 'organizationName': org.text.trim()}) : await s.login(email.text, password.text);
  }

  Future<void> forgot() async {
    if (!_mail.hasMatch(email.text.trim())) return setState(() => bad = {'email': 'Enter your email address first'});
    await ref.read(apiProvider).post('/v1/auth/forgot', {'email': email.text.trim()});
    if (mounted) toast(context, 'If that address has an account, a reset link is on its way.');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(fresh ? 'Create your account' : 'Sign in')),
        body: SafeArea(
          child: AutofillGroup(
            child: PageBody(children: [
              widget.head,
              if (fresh) TextBox('Your name', name, error: bad['name'], autofill: const [AutofillHints.name], caps: TextCapitalization.words, max: 120, next: TextInputAction.next),
              if (fresh && widget.orgLabel != null) TextBox(widget.orgLabel!, org, error: bad['org'], caps: TextCapitalization.words, max: 120, next: TextInputAction.next),
              TextBox('Email', email, email: true, error: bad['email'], autofill: const [AutofillHints.email], next: TextInputAction.next),
              TextBox('Password', password, secret: true, error: bad['password'], hint: fresh ? 'At least 10 characters' : null, autofill: [fresh ? AutofillHints.newPassword : AutofillHints.password]),
              Problem(error),
              WorkButton(fresh ? 'Create account' : 'Sign in', onPressed: go, onError: (e) => setState(() => error = e)),
              if (!fresh) Align(alignment: Alignment.centerLeft, child: WorkButton('Forgot password', primary: false, wide: false, onPressed: forgot, onError: (e) => setState(() => error = e))),
              if (widget.registerAs != null) TextButton(onPressed: () => setState(() => (fresh = !fresh, bad = {}, error = null)), child: Text(fresh ? 'I already have an account' : 'Create an account')),
              DemoDoors(widget.demoRoles),
            ]),
          ),
        ),
      );
}

/// Also the only page a new team member can open until they replace the password they were given.
class PasswordPage extends ConsumerStatefulWidget {
  const PasswordPage({super.key, this.forced = false});
  final bool forced;
  @override
  ConsumerState<PasswordPage> createState() => _PasswordPageState();
}

class _PasswordPageState extends ConsumerState<PasswordPage> {
  final now = TextEditingController(), next = TextEditingController();
  Map<String, String> bad = {};
  Object? error;
  @override
  void dispose() {
    now.dispose();
    next.dispose();
    super.dispose();
  }

  Future<void> go() async {
    setState(() => bad = {if (now.text.isEmpty) 'now': 'Enter your current password', if (next.text.length < 10) 'next': 'Use at least 10 characters'});
    if (bad.isNotEmpty) return;
    await ref.read(sessionProvider.notifier).changePassword(now.text, next.text);
    if (!mounted) return;
    toast(context, 'Password changed');
    if (!widget.forced) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.forced ? 'Choose your own password' : 'Change password')),
        body: PageBody(children: [
          if (widget.forced) const Text('You signed in with a password someone else gave you. Replace it to continue.'),
          TextBox('Current password', now, secret: true, error: bad['now'], autofill: const [AutofillHints.password]),
          TextBox('New password', next, secret: true, error: bad['next'], hint: 'At least 10 characters', autofill: const [AutofillHints.newPassword]),
          Problem(error),
          WorkButton('Save the new password', onPressed: go, onError: (e) => setState(() => error = e)),
          if (widget.forced) TextButton(onPressed: () => ref.read(sessionProvider.notifier).signOut(), child: const Text('Sign out')),
        ]),
      );
}

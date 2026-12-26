import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api.dart';

class User {
  const User({required this.id, required this.name, required this.role, this.email, this.orgName, this.mustChangePassword = false});
  factory User.from(Json j) => User(id: j['id'] as String, name: j['name'] as String, role: j['role'] as String, email: j['email'] as String?, orgName: (j['org'] as Map?)?['name'] as String?, mustChangePassword: j['mustChangePassword'] == true);
  final String id, name, role;
  final String? email, orgName;
  final bool mustChangePassword;
}

sealed class Session {
  const Session();
}

class Starting extends Session {
  const Starting();
}

class SignedOut extends Session {
  const SignedOut();
}

class SignedIn extends Session {
  const SignedIn(this.user);
  final User user;
}

final apiProvider = Provider<Api>((_) => throw UnimplementedError('Give apiProvider a value in main()'));
final sessionProvider = NotifierProvider<SessionNotifier, Session>(SessionNotifier.new);

class SessionNotifier extends Notifier<Session> {
  static const _userKey = 'user';
  Api get _api => ref.read(apiProvider);
  @override
  Session build() {
    _api.onSignedOut = () => _set(null);
    _start();
    return const Starting();
  }

  /// Opens straight away with the last known user, so the app works without signal.
  Future<void> _start() async {
    final saved = await _api.vault.read(_userKey), token = await _api.vault.read(Api.refreshKey);
    if (!ref.mounted) return;
    if (saved == null || token == null) {
      state = const SignedOut();
      return;
    }
    state = SignedIn(User.from(jsonDecode(saved) as Json));
    try {
      final u = await _api.refresh();
      if (u != null) await _set(u);
    } on ApiError {
      // No signal. The saved user stays.
    }
  }

  Future<void> _set(Json? user) async {
    await _api.vault.write(_userKey, user == null ? null : jsonEncode(user));
    if (ref.mounted) state = user == null ? const SignedOut() : SignedIn(User.from(user));
  }

  Future<void> _enter(String path, Json body) async => _set(await _api.signedIn(await _api.post(path, body) as Json));
  Future<void> login(String email, String password) => _enter('/v1/auth/login', {'email': email.trim(), 'password': password});
  Future<void> demo(String role) => _enter('/v1/demo', {'role': role});
  Future<void> register(Json body) => _enter('/v1/auth/register', body);
  Future<void> withCode(String phone, String code) => _enter('/v1/otp/verify', {'phone': phone, 'code': code});
  Future<void> changePassword(String current, String next) => _enter('/v1/auth/password', {'currentPassword': current, 'newPassword': next});
  Future<void> signOut() async {
    await _api.signOut();
    await _set(null);
  }
}

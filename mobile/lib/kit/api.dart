import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

typedef Json = Map<String, dynamic>;

class ApiError implements Exception {
  ApiError(this.status, this.message, {this.code = ''});
  final int status;
  final String message, code;

  /// No answer at all: no signal, server down, or too slow.
  bool get offline => status == 0;
  @override
  String toString() => message;
}

/// Small secrets on the device. Backed by the Keychain on iOS and the Keystore on Android.
abstract class Vault {
  Future<String?> read(String key);
  Future<void> write(String key, String? value);
}

class SecureVault implements Vault {
  static const _s = FlutterSecureStorage(iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device));
  @override
  Future<String?> read(String key) async {
    try {
      return await _s.read(key: key);
    } catch (_) {
      // Keys do not survive some restores to a new phone. Ask for a new sign-in instead of crashing.
      return null;
    }
  }

  @override
  Future<void> write(String key, String? value) => value == null ? _s.delete(key: key) : _s.write(key: key, value: value);
}

class MemoryVault implements Vault {
  MemoryVault([Map<String, String>? start]) : data = {...?start};
  final Map<String, String> data;
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String? value) async => value == null ? data.remove(key) : data[key] = value;
}

/// Where the API lives. Release builds must be given an https address with --dart-define=API_URL=...
String defaultApiUrl(int port) {
  const given = String.fromEnvironment('API_URL');
  if (given.isNotEmpty) {
    if (kReleaseMode && !given.startsWith('https://')) throw StateError('API_URL must use https in release builds');
    return given;
  }
  if (kReleaseMode) throw StateError('Set API_URL with --dart-define for release builds');
  return Platform.isAndroid ? 'http://10.0.2.2:$port' : 'http://127.0.0.1:$port';
}

class Api {
  Api(this.base, this.vault, {http.Client? client, this.wait = const Duration(milliseconds: 400)}) : _http = client ?? http.Client();
  final String base;
  final Vault vault;
  final Duration wait;
  final http.Client _http;
  String? _access;
  Future<Json?>? _refreshing;

  /// Called when the server has ended the session, never for a lost connection.
  void Function()? onSignedOut;

  static const refreshKey = 'refresh_token';

  Future<Json> signedIn(Json s) async {
    // Keep the new token on the device before using it.
    await vault.write(refreshKey, s['refreshToken'] as String?);
    _access = s['accessToken'] as String?;
    return s['user'] as Json;
  }

  /// Several calls may find the token expired at once. They share one swap, since each token works once.
  Future<Json?> refresh() => _refreshing ??= _swap().whenComplete(() => _refreshing = null);
  Future<Json?> _swap() async {
    final token = await vault.read(refreshKey);
    if (token == null) return null;
    try {
      return await signedIn(await _once('POST', '/v1/auth/refresh', body: {'refreshToken': token}, auth: false) as Json);
    } on ApiError catch (e) {
      if (e.status != 401) rethrow;
      _access = null;
      await vault.write(refreshKey, null);
      onSignedOut?.call();
      return null;
    }
  }

  Future<void> signOut() async {
    final token = await vault.read(refreshKey);
    _access = null;
    await vault.write(refreshKey, null);
    if (token != null) {
      try {
        await _once('POST', '/v1/auth/logout', body: {'refreshToken': token}, auth: false);
      } on ApiError {
        // Signed out on this phone either way. The token expires by itself.
      }
    }
  }

  Future<dynamic> get(String path) => _call('GET', path);
  Future<dynamic> post(String path, [Object? body, Duration? limit]) => _call('POST', path, body: body, limit: limit);
  Future<dynamic> put(String path, Object body) => _call('PUT', path, body: body);
  Future<dynamic> patch(String path, Object body) => _call('PATCH', path, body: body);
  Future<dynamic> delete(String path) => _call('DELETE', path);
  Future<dynamic> upload(String path, String file, {Map<String, String> fields = const {}, String? type}) => _call('POST', path, file: file, fields: fields, type: type, limit: const Duration(seconds: 90));

  Future<dynamic> _call(String method, String path, {Object? body, String? file, Map<String, String> fields = const {}, String? type, Duration? limit}) async {
    Future<dynamic> go() => _once(method, path, body: body, file: file, fields: fields, type: type, limit: limit);
    if (_access == null) await refresh();
    for (var tries = 0;; tries++) {
      try {
        return await go();
      } on ApiError catch (e) {
        if (e.status == 401 && tries == 0) {
          if (await refresh() == null) rethrow;
          continue;
        }
        // Only reads repeat by themselves. A write may have arrived even when its answer did not.
        if (method != 'GET' || tries >= 2 || !(e.offline || e.status >= 502)) rethrow;
        await Future<void>.delayed(wait * (tries + 1));
      }
    }
  }

  Future<dynamic> _once(String method, String path, {Object? body, String? file, Map<String, String> fields = const {}, String? type, bool auth = true, Duration? limit}) async {
    final uri = Uri.parse('$base$path');
    final headers = {'X-Client': 'mobile', 'Accept': 'application/json', if (auth && _access != null) 'Authorization': 'Bearer $_access'};
    http.Response r;
    try {
      final http.BaseRequest q;
      if (file != null) {
        q = http.MultipartRequest(method, uri)
          ..fields.addAll(fields)
          ..files.add(await http.MultipartFile.fromPath('file', file, contentType: type == null ? null : http.MediaType.parse(type)));
      } else {
        q = http.Request(method, uri);
        if (body != null) {
          headers['Content-Type'] = 'application/json';
          (q as http.Request).body = jsonEncode(body);
        }
      }
      q.headers.addAll(headers);
      r = await http.Response.fromStream(await _http.send(q)).timeout(limit ?? const Duration(seconds: 20));
    } on ApiError {
      rethrow;
    } catch (_) {
      throw ApiError(0, 'Cannot reach the server. Check your connection and try again.', code: 'offline');
    }
    dynamic data;
    if (r.bodyBytes.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(r.bodyBytes));
      } on FormatException {
        // A hotel or airport sign-in page answers with HTML. That is not our server.
        if (r.statusCode < 400) throw ApiError(0, 'Cannot reach the server. Check your connection and try again.', code: 'offline');
      }
    }
    if (r.statusCode < 400) return data;
    final e = data is Map ? data['error'] : null;
    throw ApiError(r.statusCode, e is Map && e['message'] is String ? e['message'] as String : 'Something went wrong. Try again.', code: e is Map ? '${e['code']}' : '');
  }

  /// Saves what a signed link points to. Signed links need no token, so none is sent.
  /// The app's own server address is used, whatever host the link names: a phone may know the server by another one.
  Future<File> download(String url, File to) async {
    try {
      final u = Uri.parse(url), r = await _http.get(Uri.parse('$base${u.path}?${u.query}')).timeout(const Duration(seconds: 60));
      if (r.statusCode != 200) throw ApiError(r.statusCode, 'The file could not be opened. Try again.');
      return await to.writeAsBytes(r.bodyBytes, flush: true);
    } on ApiError {
      rethrow;
    } catch (_) {
      throw ApiError(0, 'Cannot reach the server. Check your connection and try again.', code: 'offline');
    }
  }
}

import 'dart:async';
import 'dart:convert';
import 'dart:ui' show Size;

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// One request the app made.
class Call {
  Call(this.method, this.path, this.body, this.token);
  final String method, path;
  final dynamic body;
  final String? token;
}

class Reply {
  const Reply(this.status, [this.body]);
  final int status;
  final Object? body;
}

/// Thrown by a route to act like a phone without signal.
class NoSignal implements Exception {}

/// Stands in for the API. Routes look like "GET /v1/thing" and answer with data, a [Reply], or a function of the [Call].
class FakeServer {
  FakeServer(this.routes);
  final Map<String, Object> routes;
  final calls = <Call>[];
  List<Call> to(String route) => calls.where((c) => '${c.method} ${c.path}' == route).toList();
  http.Client get client => MockClient((q) async {
        final type = q.headers['content-type'] ?? '';
        final c = Call(q.method, q.url.path + (q.url.hasQuery ? '?${q.url.query}' : ''), type.startsWith('application/json') && q.body.isNotEmpty ? jsonDecode(q.body) : null, q.headers['authorization']);
        calls.add(c);
        final hit = routes['${c.method} ${c.path}'] ?? routes['${c.method} ${q.url.path}'];
        final r = hit is Function ? await (hit(c) as FutureOr<Object?>) : hit;
        if (hit == null) return http.Response(jsonEncode({'error': {'code': 'not_found', 'message': 'No fake for ${c.method} ${c.path}'}}), 404);
        final a = r is Reply ? r : Reply(200, r);
        return http.Response.bytes(a.body == null ? const [] : utf8.encode(jsonEncode(a.body)), a.status, headers: {'content-type': 'application/json'});
      });
}

Map<String, Object?> person(String role, {String id = 'u1', bool temp = false}) => {'id': id, 'name': 'Ada Lee', 'role': role, 'email': 'ada@example.com', 'org': null, 'mustChangePassword': temp};
Map<String, Object?> session(Map<String, Object?> user, [String n = '1']) => {'accessToken': 'access$n', 'refreshToken': 'refresh$n', 'user': user};

/// A tall phone, so forms are fully built without scrolling in every step.
void tallPhone(WidgetTester t, [double height = 3200]) {
  t.view.physicalSize = Size(420 * 2, height * 2);
  t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
}

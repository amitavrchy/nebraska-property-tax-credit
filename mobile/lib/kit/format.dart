const _long = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

String grouped(int n) => n.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => ',');
String money(num n, {bool cents = false}) {
  final v = (n * 100).round(), w = v.abs() ~/ 100, c = v.abs() % 100;
  return '${v < 0 ? '-' : ''}\$${grouped(w)}${cents || c > 0 ? '.${c.toString().padLeft(2, '0')}' : ''}';
}

/// "January 18, 2027" from "2027-01-18".
String day(String iso) => '${_long[int.parse(iso.substring(5, 7)) - 1]} ${int.parse(iso.substring(8, 10))}, ${iso.substring(0, 4)}';
String monthOf(String iso) => '${_long[int.parse(iso.substring(5, 7)) - 1]} ${iso.substring(0, 4)}';
String moment(DateTime t) {
  final d = t.toLocal(), h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${_long[d.month - 1].substring(0, 3)} ${d.day}, ${d.year}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// Reads "$1,234.50". Null for anything that is not a plain amount.
double? amount(String v) {
  final n = double.tryParse(v.replaceAll(RegExp(r'[$,\s]'), ''));
  return n == null || !n.isFinite || n < 0 ? null : (n * 100).round() / 100;
}

String plural(int n, String one, [String? many]) => '${grouped(n)} ${n == 1 ? one : many ?? '${one}s'}';
String percent(num r) => '${(r * 100).round()}%';

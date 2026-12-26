import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api.dart';

enum Tone { good, warn, bad, info, neutral }

/// The few colours each app chooses. Everything else is drawn from these.
@immutable
class Look extends ThemeExtension<Look> {
  const Look({required this.ink, required this.muted, required this.ground, required this.surface, required this.line, required this.lineStrong, required this.action, required this.onAction, required this.link, required this.bar, required this.good, required this.goodSoft, required this.warn, required this.warnSoft, required this.bad, required this.badSoft, required this.info, required this.infoSoft, this.radius = 8, this.headFont});
  final Color ink, muted, ground, surface, line, lineStrong, action, onAction, link, bar, good, goodSoft, warn, warnSoft, bad, badSoft, info, infoSoft;
  final double radius;
  final String? headFont;
  (Color, Color) tone(Tone t) => switch (t) { Tone.good => (good, goodSoft), Tone.warn => (warn, warnSoft), Tone.bad => (bad, badSoft), Tone.info => (info, infoSoft), Tone.neutral => (muted, ground) };
  @override
  Look copyWith() => this;
  @override
  Look lerp(Look? other, double t) => t < .5 ? this : other ?? this;
}

extension LookOf on BuildContext {
  Look get look => Theme.of(this).extension<Look>()!;
  TextTheme get text => Theme.of(this).textTheme;
}

ThemeData themeFor(Look k, String font, {double size = 16}) {
  final head = TextStyle(fontFamily: k.headFont ?? font, fontWeight: FontWeight.w700, color: k.ink, height: 1.2);
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(k.radius));
  final edge = OutlineInputBorder(borderRadius: BorderRadius.circular(k.radius), borderSide: BorderSide(color: k.lineStrong));
  final body = TextStyle(fontFamily: font, color: k.ink, fontSize: size, height: 1.45);
  const tall = Size(64, 52);
  return ThemeData(
    useMaterial3: true,
    fontFamily: font,
    scaffoldBackgroundColor: k.ground,
    extensions: [k],
    colorScheme: ColorScheme.fromSeed(seedColor: k.action, primary: k.action, onPrimary: k.onAction, surface: k.surface, onSurface: k.ink, error: k.bad, outline: k.lineStrong, secondaryContainer: k.action, onSecondaryContainer: k.onAction),
    textTheme: TextTheme(bodyLarge: body, bodyMedium: body, bodySmall: body.copyWith(fontSize: size - 2, color: k.muted), titleLarge: head.copyWith(fontSize: size * 1.3), titleMedium: head.copyWith(fontSize: size * 1.08), headlineMedium: head.copyWith(fontSize: size * 1.75), labelLarge: body.copyWith(fontWeight: FontWeight.w700, height: 1.2)),
    appBarTheme: AppBarTheme(backgroundColor: k.bar, foregroundColor: Colors.white, elevation: 0, scrolledUnderElevation: 0, centerTitle: false, systemOverlayStyle: SystemUiOverlayStyle.light, titleTextStyle: head.copyWith(fontSize: size * 1.2, color: Colors.white)),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: tall, shape: shape, backgroundColor: k.action, foregroundColor: k.onAction, textStyle: body.copyWith(fontWeight: FontWeight.w700, height: 1.2))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: tall, shape: shape, backgroundColor: k.surface, foregroundColor: k.ink, side: BorderSide(color: k.lineStrong), textStyle: body.copyWith(fontWeight: FontWeight.w700, height: 1.2))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 48), foregroundColor: k.link, textStyle: body.copyWith(fontWeight: FontWeight.w700, height: 1.2))),
    inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: k.surface, border: edge, enabledBorder: edge, focusedBorder: edge.copyWith(borderSide: BorderSide(color: k.link, width: 2.5)), errorBorder: edge.copyWith(borderSide: BorderSide(color: k.bad, width: 1.5)), errorMaxLines: 4, helperMaxLines: 4, labelStyle: body.copyWith(color: k.muted), helperStyle: body.copyWith(fontSize: size - 2, color: k.muted), contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15)),
    dividerTheme: DividerThemeData(color: k.line, space: 1),
    navigationBarTheme: NavigationBarThemeData(backgroundColor: k.surface, indicatorColor: k.action, iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? k.onAction : k.muted)), labelTextStyle: WidgetStatePropertyAll(body.copyWith(fontSize: size - 3, fontWeight: FontWeight.w600))),
    snackBarTheme: SnackBarThemeData(backgroundColor: k.ink, contentTextStyle: body.copyWith(color: Colors.white), behavior: SnackBarBehavior.floating, shape: shape),
    listTileTheme: ListTileThemeData(titleTextStyle: body.copyWith(fontWeight: FontWeight.w600), subtitleTextStyle: body.copyWith(fontSize: size - 2, color: k.muted)),
  );
}

/// Fixed interface words, replaceable for apps in more than one language.
class Words {
  static String Function(String) of = (s) => s;
}

String messageOf(Object e) => Words.of(e is ApiError ? e.message : 'Something went wrong. Try again.');

void toast(BuildContext c, String text) => ScaffoldMessenger.of(c)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(text)));

/// A scrolling page with even gaps, kept to a readable width on tablets.
class PageBody extends StatelessWidget {
  const PageBody({super.key, required this.children, this.gap = 16, this.onRefresh, this.controller});
  final List<Widget> children;
  final double gap;
  final Future<void> Function()? onRefresh;
  final ScrollController? controller;
  @override
  Widget build(BuildContext context) {
    final list = LayoutBuilder(builder: (context, box) {
      final side = box.maxWidth > 680 ? (box.maxWidth - 640) / 2 : 18.0;
      return ListView.separated(controller: controller, physics: const AlwaysScrollableScrollPhysics(), padding: EdgeInsets.fromLTRB(side, 20, side, 32 + MediaQuery.paddingOf(context).bottom), itemCount: children.length, separatorBuilder: (_, _) => SizedBox(height: gap), itemBuilder: (_, i) => children[i]);
    });
    return onRefresh == null ? list : RefreshIndicator(onRefresh: onRefresh!, child: list);
  }
}

class Notice extends StatelessWidget {
  const Notice(this.text, {super.key, this.tone = Tone.info, this.title, this.action});
  final String text;
  final String? title;
  final Tone tone;
  final Widget? action;
  @override
  Widget build(BuildContext context) {
    final (ink, soft) = context.look.tone(tone);
    return Semantics(
      liveRegion: true,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        decoration: BoxDecoration(color: soft, border: Border(left: BorderSide(color: ink, width: 4))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [if (title != null) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(title!, style: context.text.labelLarge)), Text(text), if (action != null) Padding(padding: const EdgeInsets.only(top: 8), child: action)]),
      ),
    );
  }
}

class Problem extends StatelessWidget {
  const Problem(this.error, {super.key});
  final Object? error;
  @override
  Widget build(BuildContext context) => error == null ? const SizedBox.shrink() : Notice(messageOf(error!), tone: Tone.bad);
}

/// Colour plus words, never colour alone.
class StatusText extends StatelessWidget {
  const StatusText(this.text, this.tone, {super.key});
  final String text;
  final Tone tone;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [Padding(padding: const EdgeInsets.only(top: 5, right: 7), child: Container(width: 10, height: 10, color: context.look.tone(tone).$1)), Flexible(child: Text(text, style: context.text.bodyMedium!.copyWith(fontWeight: FontWeight.w600)))]);
}

class Box extends StatelessWidget {
  const Box({super.key, required this.child, this.edge, this.pad = const EdgeInsets.all(16)});
  final Widget child;
  final Color? edge;
  final EdgeInsets pad;
  @override
  Widget build(BuildContext context) => Container(width: double.infinity, padding: pad, decoration: BoxDecoration(color: context.look.surface, border: Border.all(color: edge ?? context.look.line, width: edge == null ? 1 : 2), borderRadius: BorderRadius.circular(context.look.radius)), child: child);
}

/// A button that waits for its work, shows it, and ignores extra taps.
class WorkButton extends StatefulWidget {
  const WorkButton(this.label, {super.key, required this.onPressed, this.primary = true, this.icon, this.onError, this.enabled = true, this.wide = true});
  final String label;
  final Future<void> Function() onPressed;
  final void Function(Object?)? onError;
  final bool primary, enabled, wide;
  final IconData? icon;
  @override
  State<WorkButton> createState() => _WorkButtonState();
}

class _WorkButtonState extends State<WorkButton> {
  bool busy = false;
  Future<void> run() async {
    if (busy) return;
    setState(() => busy = true);
    widget.onError?.call(null);
    try {
      await widget.onPressed();
    } catch (e) {
      if (mounted) widget.onError == null ? toast(context, messageOf(e)) : widget.onError!(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final go = widget.enabled && !busy ? run : null;
    final icon = busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.5)) : widget.icon == null ? null : Icon(widget.icon);
    final label = Text(widget.label, textAlign: TextAlign.center);
    final b = widget.primary ? FilledButton.icon(onPressed: go, icon: icon, label: label) : OutlinedButton.icon(onPressed: go, icon: icon, label: label);
    return widget.wide ? SizedBox(width: double.infinity, child: b) : b;
  }
}

/// Loading, failure with a way out, or the content. Old content stays on screen while it reloads.
class Loaded<T> extends StatelessWidget {
  const Loaded(this.value, {super.key, required this.builder, required this.retry});
  final AsyncValue<T> value;
  final Widget Function(T) builder;
  final VoidCallback retry;
  @override
  Widget build(BuildContext context) {
    if (value.hasValue) return builder(value.requireValue);
    if (value.hasError) return PageBody(children: [Notice(messageOf(value.error!), tone: Tone.bad, action: OutlinedButton(onPressed: retry, child: Text(Words.of('Try again'))))]);
    return Center(child: CircularProgressIndicator(semanticsLabel: Words.of('Loading')));
  }
}

class TextBox extends StatelessWidget {
  const TextBox(this.label, this.c, {super.key, this.hint, this.error, this.number = false, this.money = false, this.secret = false, this.email = false, this.phone = false, this.max, this.lines = 1, this.onChanged, this.focus, this.next, this.autofill, this.caps = TextCapitalization.none, this.onSubmitted});
  final String label;
  final TextEditingController c;
  final String? hint, error;
  final bool number, money, secret, email, phone;
  final int? max;
  final int lines;
  final ValueChanged<String>? onChanged, onSubmitted;
  final FocusNode? focus;
  final TextInputAction? next;
  final Iterable<String>? autofill;
  final TextCapitalization caps;
  @override
  Widget build(BuildContext context) => TextField(controller: c, focusNode: focus, obscureText: secret, autocorrect: !(secret || email), enableSuggestions: !(secret || email), minLines: lines == 1 ? null : lines, maxLines: secret || lines == 1 ? 1 : lines * 3, maxLength: max, textInputAction: next, autofillHints: autofill, textCapitalization: caps, keyboardType: email ? TextInputType.emailAddress : phone ? TextInputType.phone : number || money ? const TextInputType.numberWithOptions(decimal: true) : lines > 1 ? TextInputType.multiline : null, onChanged: onChanged, onSubmitted: onSubmitted, decoration: InputDecoration(labelText: label, helperText: hint, errorText: error, prefixText: money ? '\$ ' : null, counterText: ''));
}

class Choice<T> extends StatelessWidget {
  const Choice(this.label, this.value, this.options, this.onChanged, {super.key, this.error, this.hint});
  final String label;
  final T? value;
  final List<(T, String)> options;
  final ValueChanged<T?>? onChanged;
  final String? error, hint;
  @override
  Widget build(BuildContext context) => DropdownButtonFormField<T>(key: ValueKey((label, value)), initialValue: options.any((o) => o.$1 == value) ? value : null, isExpanded: true, style: context.text.bodyLarge, items: [for (final (v, l) in options) DropdownMenuItem(value: v, child: Text(l, overflow: TextOverflow.ellipsis))], onChanged: onChanged, decoration: InputDecoration(labelText: label, errorText: error, helperText: hint));
}

/// Dates are calendar days as text (2026-12-26), so a time zone can never move them.
class DateBox extends StatelessWidget {
  const DateBox(this.label, this.value, this.onChanged, {super.key, required this.show, this.first, this.last, this.error, this.hint, this.clearable = false});
  final String label;
  final String? value;
  final ValueChanged<String?> onChanged;
  final String Function(String) show;
  final String? first, last, error, hint;
  final bool clearable;
  @override
  Widget build(BuildContext context) {
    Future<void> pick() async {
      final lo = DateTime.parse(first ?? '1900-01-01'), hi = DateTime.parse(last ?? '2100-12-31');
      var at = value == null ? DateTime.now() : DateTime.parse(value!);
      if (at.isBefore(lo)) at = lo;
      if (at.isAfter(hi)) at = hi;
      final d = await showDatePicker(context: context, initialDate: at, firstDate: lo, lastDate: hi);
      if (d != null) onChanged(isoDay(d));
    }

    return Semantics(
      button: true,
      label: '$label, ${value == null ? Words.of('Not set') : show(value!)}',
      onTap: pick,
      excludeSemantics: !clearable,
      child: InkWell(
        onTap: pick,
        borderRadius: BorderRadius.circular(context.look.radius),
        child: InputDecorator(isEmpty: value == null, decoration: InputDecoration(labelText: label, errorText: error, helperText: hint, suffixIcon: clearable && value != null ? IconButton(tooltip: Words.of('Clear'), icon: const Icon(Icons.close), onPressed: () => onChanged(null)) : const Icon(Icons.calendar_today_outlined)), child: value == null ? null : Text(show(value!))),
      ),
    );
  }
}

String isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Today in Nebraska. Deadlines and "not in the future" checks follow the state's calendar, wherever the phone is.
String today([DateTime? at]) => isoDay(nebraskaTime(at ?? DateTime.now()));

/// Central Time, with daylight time from the second Sunday of March to the first Sunday of November at 2 a.m.
DateTime nebraskaTime(DateTime at) {
  final u = at.toUtc();
  DateTime sunday(int month, int nth, int hour) => DateTime.utc(u.year, month, 1 + (7 - DateTime.utc(u.year, month).weekday) % 7 + 7 * (nth - 1), hour);
  final summer = !u.isBefore(sunday(3, 2, 8)) && u.isBefore(sunday(11, 1, 7));
  return u.subtract(Duration(hours: summer ? 5 : 6));
}

Future<bool> confirm(BuildContext c, String title, String body, String yes, {String? no}) async =>
    await showDialog<bool>(context: c, builder: (c) => AlertDialog(title: Text(title), content: Text(body), actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(no ?? Words.of('Cancel'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(yes))])) ??
    false;

/// A form that slides up. [builder] gets a function that closes it.
Future<T?> sheet<T>(BuildContext c, String title, Widget Function(BuildContext) builder) => showModalBottomSheet<T>(context: c, isScrollControlled: true, useSafeArea: true, showDragHandle: true, backgroundColor: c.look.surface, builder: (c) => Padding(padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(c).bottom), child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [Text(title, style: c.text.titleLarge), builder(c)]))));

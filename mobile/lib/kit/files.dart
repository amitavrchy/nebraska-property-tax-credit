import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart' show Rect;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';

/// Returns the path of a photo, or null if the person backed out.
typedef PhotoTaker = Future<String?> Function(bool camera);
final takePhotoProvider = Provider<PhotoTaker>((_) => (camera) async {
      try {
        return (await ImagePicker().pickImage(source: camera ? ImageSource.camera : ImageSource.gallery, maxWidth: 2600, maxHeight: 2600, imageQuality: 88))?.path;
      } catch (_) {
        throw ApiError(-1, 'The camera or photos could not be opened. Allow access in your phone settings.');
      }
    });

/// Hands a PDF to the system sheet to print, save or send. The copy is removed afterwards.
typedef PdfSharer = Future<void> Function(Api api, String url, String name);
final sharePdfProvider = Provider<PdfSharer>((_) => (api, url, name) async {
      final dir = await (await getTemporaryDirectory()).createTemp('pdf'), f = await api.download(url, File('${dir.path}/$name'));
      try {
        await SharePlus.instance.share(ShareParams(files: [XFile(f.path, mimeType: 'application/pdf')], sharePositionOrigin: const Rect.fromLTWH(0, 0, 100, 100)));
      } finally {
        // Android may still be reading the file for the app that received it.
        Future<void>.delayed(const Duration(minutes: 2), () => dir.delete(recursive: true).ignore());
      }
    });

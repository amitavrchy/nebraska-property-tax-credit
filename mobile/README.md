# Property Tax Credit, phone app

Setup, tests and limits are in the [project README](../README.md).

```bash
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3001    # Android emulator
flutter run --dart-define=API_URL=http://localhost:3001   # iPhone simulator
```

On a real phone, use this Mac's address on the local network. Plain `http` works in debug builds only.

`lib/kit` is shared by the three projects: calls to the API, sign-in, and common widgets. The test in `integration_test` runs the whole app against a local API with demo data. It can also read a photo: `--dart-define=STATEMENT_URL=<address of a sample statement photo>`.

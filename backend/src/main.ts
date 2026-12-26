import { existsSync } from 'fs';
if (existsSync('.env')) process.loadEnvFile('.env');

async function main() {
  // Imported after .env is loaded, because configuration is validated on import.
  const { start } = await import('./platform/bootstrap');
  const { AppModule } = await import('./app.module');
  await start(AppModule);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

import { z } from 'zod';

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

/** Settings every service needs. App-specific settings extend this in src/app.env.ts. */
export const baseEnv = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive(),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// URL'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  DATA_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 random bytes, base64 encoded'),
  CORS_ORIGINS: z.string().default('').transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  PUBLIC_API_URL: z.string().url(),
  PUBLIC_WEB_URL: z.string().url(),
  FILE_DIR: z.string().default('./.data/files'),
  /** With a bucket set, files go to S3-compatible storage and not to FILE_DIR. */
  S3_BUCKET: z.string().optional(),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('auto'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** Opens the made-up accounts to every visitor. For showing the app only, never beside real people's data. */
  DEMO: bool,
  JOBS_ENABLED: bool,
  TRUST_PROXY: bool,
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
});
export type BaseEnv = z.infer<typeof baseEnv>;

/** Checks across several settings. Every app calls this from its own superRefine. */
export function checkBase(e: BaseEnv & { STRIPE_SECRET_KEY?: string }, ctx: z.RefinementCtx) {
  const bad = (key: string, message: string) => ctx.addIssue({ code: 'custom', path: [key], message });
  if (e.S3_BUCKET) for (const k of ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) if (!e[k]) bad(k, 'required when S3_BUCKET is set');
  // Anyone can walk into a demo, so it must not be able to spend money or write to real people.
  if (e.DEMO) for (const k of ['STRIPE_SECRET_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'RESEND_API_KEY'] as const) if (e[k]) bad(k, 'must be empty when DEMO=true');
}

export function parseEnv<T extends z.ZodTypeAny>(schema: T, source: NodeJS.ProcessEnv = process.env): z.infer<T> {
  // An empty value in a .env file means "not set".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (parsed.success) return parsed.data;
  // Names and reasons only: values may be secrets.
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
}

import { z } from 'zod';
import { baseEnv, checkBase, parseEnv } from './platform/env';

export const env = parseEnv(baseEnv.extend({
  SERVICE_NAME: z.string().default('nebraska-property-tax-credit'),
  PORT: z.coerce.number().int().positive().default(3001),
  /** Price of generating one official form, in cents. */
  FILING_FEE_CENTS: z.coerce.number().int().min(50).default(1900),
  /** Yearly price of the CPA plan, in cents. */
  CPA_PLAN_CENTS: z.coerce.number().int().min(50).default(49900),
  /** "simulated" completes checkout without any money. It is refused in production, except in a demo. */
  PAYMENTS: z.enum(['simulated', 'stripe']).default('simulated'),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
}).superRefine((e, ctx) => {
  checkBase(e, ctx);
  if (e.NODE_ENV === 'production' && !e.DEMO && e.PAYMENTS === 'simulated') ctx.addIssue({ code: 'custom', path: ['PAYMENTS'], message: 'simulated payments cannot run in production' });
  if (e.PAYMENTS === 'stripe' && !e.STRIPE_SECRET_KEY) ctx.addIssue({ code: 'custom', path: ['STRIPE_SECRET_KEY'], message: 'required when PAYMENTS=stripe' });
  if (e.PAYMENTS === 'stripe' && !e.STRIPE_WEBHOOK_SECRET) ctx.addIssue({ code: 'custom', path: ['STRIPE_WEBHOOK_SECRET'], message: 'required when PAYMENTS=stripe' });
}));

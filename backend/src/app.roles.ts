export type Role = 'HOMEOWNER' | 'CPA' | 'SYSTEM_ADMIN';
export const SELF_SIGNUP_ROLES = { HOMEOWNER: { needsOrg: false }, CPA: { needsOrg: true } } as const;
export const ORG_ADMIN_ROLES: Role[] = ['CPA'];
export const ORG_CREATABLE_ROLES: Role[] = ['CPA'];
/** Days without use after which a person must sign in again. */
export const sessionDays = (_r: Role) => 30;
/** Made-up accounts from prisma/seed.ts that a visitor may open when DEMO is on. */
export const DEMO_ACCOUNTS: { role: Role; email: string; label: string; about: string }[] = [
  { role: 'HOMEOWNER', email: 'owner@demo.test', label: 'A homeowner', about: 'Two claims in progress, with the state form ready to fill' },
  { role: 'CPA', email: 'cpa@demo.test', label: 'A CPA firm', about: 'Four clients, import from a spreadsheet, forms in one ZIP' },
  { role: 'SYSTEM_ADMIN', email: 'admin@demo.test', label: 'The site admin', about: 'Claims, payments and the activity log' },
];

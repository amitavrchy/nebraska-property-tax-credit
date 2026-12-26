export const money = (n: number, cents = false) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
/** Calendar dates (YYYY-MM-DD) are shown as written, with no time zone shift. */
export const day = (iso?: string | null, locale = 'en-US') => iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : '';
export const shortDay = (iso?: string | null, locale = 'en-US') => iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '';
export const month = (ym: string, locale = 'en-US') => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', month: 'long', year: 'numeric' });
/** Moments in time, shown in Nebraska's main time zone. */
export const moment = (iso?: string | null) => iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
export const words = (s: string) => { const t = s.replace(/[._]/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
export const percent = (n: number) => `${Math.round(n * 1000) / 10}%`;

import { BadRequestException } from '@nestjs/common';
import { parse } from 'csv-parse/sync';

/** Quotes per RFC 4180 and defuses cells a spreadsheet would run as a formula. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function readCsv(buf: Buffer, required: string[], maxRows = 5000): Record<string, string>[] {
  let rows: Record<string, string>[];
  try {
    rows = parse(buf, { bom: true, trim: true, skip_empty_lines: true, relax_column_count: true,
      columns: (h: string[]) => h.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')) });
  } catch { throw new BadRequestException('This file could not be read as CSV'); }
  if (!rows.length) throw new BadRequestException('The file has no data rows');
  if (rows.length > maxRows) throw new BadRequestException(`Import at most ${maxRows} rows at a time`);
  const missing = required.filter((c) => !(c in rows[0]));
  if (missing.length) throw new BadRequestException(`Missing columns: ${missing.join(', ')}`);
  return rows;
}

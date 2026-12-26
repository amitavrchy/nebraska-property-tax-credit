import { readFile } from 'fs/promises';
import { join } from 'path';
import { PDFDocument, PDFFont, PDFTextField, StandardFonts, rgb } from 'pdf-lib';
import type { computeCredit } from './credit';

export interface Taxpayer { firstName: string; lastName: string; spouseFirstName?: string; spouseLastName?: string; address: string; city: string; state: string; zip: string }
type Computed = ReturnType<typeof computeCredit>;

const COLUMNS = {
  year: /^Property Tax Year.*Row(\d+)$/, county: /^Nebraska County Number.*Row(\d+)$/, parcel: /^Parcel ID Number.*Row(\d+)$/,
  school: /^Nebraska School District Property Taxes You PaidRow(\d+)$/,
  // 2022 and 2023 name this column "...Paid00", "...Paid00_2"; later years use "...PaidRow1".
  college: /^Nebraska Community College Property Taxes You Paid(?:Row(\d+)|00(?:_(\d+))?)$/,
};
/** Field names differ from year to year on the official PTCX. */
const NAMES: Record<number, [string, string, string, string]> = {
  2022: ['Last Name', 'Last Name 2', 'Last Name_2', 'Last Name 3'], 2023: ['Last Name', 'Last Name 2', 'Last Name_2', 'Last Name 3'],
  2024: ['First Name and Initial', 'Last Name', 'First Name and Initial_2', 'Last Name_2'], 2025: ['First Name', 'Last Name', 'First Name 2', 'Last Name_2'],
};
const money = (n: number) => n.toLocaleString('en-US');

/**
 * Fills the official state PDF. The file stays editable and the Social Security number is left
 * blank on purpose: the taxpayer types or writes it in, so it never passes through this service.
 */
export async function fillForm(formType: 'PTC' | 'PTCX', c: Computed, t: Taxpayer, returnType = '1040N'): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(await readFile(join(__dirname, '..', 'assets', 'forms', `${formType.toLowerCase()}${c.taxYear}.pdf`)));
  const form = pdf.getForm(), font = await pdf.embedFont(StandardFonts.Helvetica);
  const fields = new Map(form.getFields().map((f) => [f.getName(), f]));
  const latin = (v: string) => { try { font.encodeText(v); return v; } catch { return v.normalize('NFD').replace(/[^\x20-\x7e]/g, ''); } };
  const set = (name: string, value: string | number | undefined) => {
    if (value === undefined || value === '') return;
    const f = fields.get(name);
    if (!(f instanceof PDFTextField)) throw new Error(`Form ${formType} ${c.taxYear} has no text field "${name}"`);
    const v = latin(String(value)); f.setMaxLength(undefined as any); f.setText(v); f.setFontSize(fit(font, v, f)); f.updateAppearances(font);
  };
  const cells: Record<keyof typeof COLUMNS, Map<number, string>> = { year: new Map(), county: new Map(), parcel: new Map(), school: new Map(), college: new Map() };
  for (const name of fields.keys()) for (const k of Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]) { const m = COLUMNS[k].exec(name); if (m) cells[k].set(Number(m[1] ?? m[2] ?? 1), name); }

  if (formType === 'PTC') {
    set('Name on Tax Return', [`${t.firstName} ${t.lastName}`, t.spouseFirstName && `${t.spouseFirstName} ${t.spouseLastName ?? t.lastName}`].filter(Boolean).join(' & '));
    form.getCheckBox(returnType.replace('-', '')).check();
  } else {
    const n = NAMES[c.taxYear];
    set(n[0], t.firstName); set(n[1], t.lastName); set(n[2], t.spouseFirstName); set(n[3], t.spouseFirstName ? t.spouseLastName ?? t.lastName : undefined);
    set('Current Mailing Address Number and Street or PO Box', t.address);
    if (fields.has('City State ZIP Code')) set('City State ZIP Code', `${t.city}, ${t.state} ${t.zip}`);
    else { set('City', t.city); set('State', t.state); set(fields.has('ZIP Code') ? 'ZIP Code' : 'Zip Code', t.zip); }
  }
  const capacity = cells.year.size;
  c.lines.slice(0, capacity).forEach((l, i) => {
    set(cells.year.get(i + 1)!, l.propertyTaxYear); set(cells.county.get(i + 1)!, l.countyNumber); set(cells.parcel.get(i + 1)!, l.parcelId);
    if (c.schoolRate !== null) set(cells.school.get(i + 1)!, money(l.schoolTax));
    set(cells.college.get(i + 1)!, money(l.collegeTax));
  });
  if (c.schoolRate !== null) {
    set('1', money(c.schoolCredit)); set('2', money(c.collegeCredit));
    set('Nebraska School District Property Taxes You Paid3a', money(c.schoolTotal)); set('3b', money(c.collegeTotal));
  } else { set('1', money(c.collegeCredit)); set('2a', money(c.collegeTotal)); }
  // Instructions: attach a schedule in the same format when Part B runs out of rows.
  if (c.lines.length > capacity) schedule(pdf, font, c, capacity, `${t.firstName} ${t.lastName}`, formType, latin);
  pdf.setTitle(`Form ${formType} ${c.taxYear}`);
  return pdf.save({ updateFieldAppearances: false });
}

function fit(font: PDFFont, text: string, f: PDFTextField) {
  const { width } = f.acroField.getWidgets()[0].getRectangle();
  let size = 10; while (size > 5 && font.widthOfTextAtSize(text, size) > width - 6) size -= 0.5;
  return size;
}
function schedule(pdf: PDFDocument, font: PDFFont, c: Computed, from: number, name: string, formType: string, latin: (s: string) => string) {
  const PER_PAGE = 38, rest = c.lines.slice(from), x = [40, 120, 230, 380, 490];
  for (let p = 0; p * PER_PAGE < rest.length; p++) {
    const page = pdf.addPage([612, 792]); const put = (s: string, px: number, y: number, size = 9) => page.drawText(s, { x: px, y, size, font, color: rgb(0, 0, 0) });
    put(`Form ${formType} ${c.taxYear}, Part B: additional parcels`, 40, 745, 13); put(latin(name), 40, 728, 10);
    ['Property tax year', 'County number', 'Parcel ID number', c.schoolRate !== null ? 'School district' : '', 'Community college'].forEach((h, i) => put(h, x[i], 702));
    rest.slice(p * PER_PAGE, (p + 1) * PER_PAGE).forEach((l, i) => [l.propertyTaxYear, l.countyNumber, l.parcelId, c.schoolRate !== null ? money(l.schoolTax) : '', money(l.collegeTax)].forEach((v, k) => put(String(v), x[k], 684 - i * 16)));
  }
}

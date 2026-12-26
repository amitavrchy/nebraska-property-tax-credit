import { addYears, isIsoDate } from '../platform/dates';
import { county, RULES_VERSION, taxYear } from './tax-years';

export interface CreditLine { propertyTaxYear: number; countyNumber: number; parcelId: string; schoolTax: number; collegeTax: number }
/** Bad input the user can fix. Mapped to a 400 by the callers. */
export class RuleError extends Error {}

/** The form asks for whole dollars: 50 cents and up rounds to the next dollar. */
export const wholeDollars = (n: number) => Math.floor(Math.round(n * 100) / 100 + 0.5);

const LANCASTER = 55;
/** Lancaster County parcel IDs carry dashes. The other 92 counties use 9 or 10 digits. */
export function normalizeParcel(countyNumber: number, raw: string) {
  const id = raw.trim();
  if (countyNumber === LANCASTER) {
    const d = id.replace(/\D/g, '');
    if (d.length !== 13) throw new RuleError('Lancaster County parcel IDs look like 17-12-345-678-000');
    return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 7)}-${d.slice(7, 10)}-${d.slice(10)}`;
  }
  const d = id.replace(/[\s-]/g, '');
  if (!/^\d{9,10}$/.test(d)) throw new RuleError('Parcel ID must be 9 or 10 digits');
  return d;
}

export function computeCredit(year: number, input: CreditLine[]) {
  const rules = taxYear(year);
  if (!rules) throw new RuleError(`Tax year ${year} is not supported`);
  if (!input.length) throw new RuleError('Add at least one parcel');
  const seen = new Set<string>();
  const lines = input.map((l) => {
    if (!county(l.countyNumber)) throw new RuleError('Choose a Nebraska county');
    if (l.propertyTaxYear > year) throw new RuleError(`Taxes paid in ${year} cannot be for property tax year ${l.propertyTaxYear}`);
    if (year - l.propertyTaxYear >= 6) throw new RuleError('Taxes five or more years delinquent when paid do not qualify');
    if (l.schoolTax < 0 || l.collegeTax < 0) throw new RuleError('Amounts cannot be negative');
    const parcelId = normalizeParcel(l.countyNumber, l.parcelId);
    const key = `${l.propertyTaxYear}/${l.countyNumber}/${parcelId}`;
    if (seen.has(key)) throw new RuleError(`Parcel ${parcelId} is listed twice for ${l.propertyTaxYear}`);
    seen.add(key);
    return { propertyTaxYear: l.propertyTaxYear, countyNumber: l.countyNumber, parcelId, schoolTax: rules.schoolRate === null ? 0 : wholeDollars(l.schoolTax), collegeTax: wholeDollars(l.collegeTax) };
  });
  const schoolTotal = lines.reduce((s, l) => s + l.schoolTax, 0), collegeTotal = lines.reduce((s, l) => s + l.collegeTax, 0);
  const schoolCredit = wholeDollars(schoolTotal * (rules.schoolRate ?? 0)), collegeCredit = wholeDollars(collegeTotal * rules.collegeRate);
  return { taxYear: year, lines, schoolTotal, collegeTotal, schoolCredit, collegeCredit, totalCredit: schoolCredit + collegeCredit,
    schoolRate: rules.schoolRate, collegeRate: rules.collegeRate, preliminary: rules.status === 'pending', rulesVersion: RULES_VERSION, source: rules.source,
    ignoredSchoolTax: rules.schoolRate === null && input.some((l) => l.schoolTax > 0) };
}

/**
 * Which form applies and until when. The PTCX instructions allow three years from the date the
 * original 1040N was filed. For a return never filed we do not guess a date.
 */
export function claimWindow(year: number, originalFiledOn: string | null | undefined, today: string) {
  const rules = taxYear(year);
  if (!rules) throw new RuleError(`Tax year ${year} is not supported`);
  if (originalFiledOn) {
    if (!isIsoDate(originalFiledOn)) throw new RuleError('Enter the filing date as YYYY-MM-DD');
    if (originalFiledOn > today) throw new RuleError('The filing date cannot be in the future');
    if (originalFiledOn < `${year + 1}-01-01`) throw new RuleError(`A ${year} return cannot have been filed before ${year + 1}`);
    const claimBy = addYears(originalFiledOn, 3);
    return { formType: 'PTCX' as const, claimBy, open: today <= claimBy, formAvailable: rules.forms.PTCX,
      note: today <= claimBy ? `Mail Form PTCX by ${claimBy}, three years after the original return was filed.` : `The three-year window closed on ${claimBy}.` };
  }
  return { formType: 'PTC' as const, claimBy: null, open: true, formAvailable: rules.forms.PTC,
    note: rules.status === 'pending' ? `The state has not published the ${year} form yet. Tax data is usually ready in late January.`
      : rules.forms.PTC ? `File Form PTC together with your ${year} Form 1040N. If that return is already late, ask the Department of Revenue whether a refund is still allowed.`
        : `Ask the Department of Revenue whether a ${year} refund is still allowed.` };
}

import { COUNTIES } from './tax-years';
/** Suggestions read from a tax statement photo. The user confirms every figure before it is used. */
export function readStatement(text: string) {
  const amount = (re: RegExp) => { for (const l of text.split('\n')) if (re.test(l) && !/bond/i.test(l)) { const m = [...l.matchAll(/\$?\s?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\b/g)].pop(); if (m) return Number(`${m[1].replace(/,/g, '')}.${m[2]}`); } return null; };
  const c = COUNTIES.find((x) => new RegExp(`\\b${x.name}\\s+county\\b`, 'i').test(text));
  const parcel = /\b(\d{2}-\d{2}-\d{3}-\d{3}-\d{3})\b/.exec(text) ?? /(?:parcel|property)\s*(?:id|no|number|#)?[\s:.#]*(\d{9,10})\b/i.exec(text);
  const year = /\b(20[12]\d)\b(?=.{0,40}(?:tax|statement))/i.exec(text) ?? /(?:tax year|statement)\D{0,20}(20[12]\d)/i.exec(text);
  return { countyNumber: c?.number ?? null, parcelId: parcel?.[1] ?? null, propertyTaxYear: year ? Number(year[1]) : null, schoolTax: amount(/school|\bsd\b/i), collegeTax: amount(/comm(?:unity|\.)?\s*coll/i) };
}

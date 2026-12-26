import { county, HOMESTEAD } from './tax-years';

export type HomesteadCategory = 'age65' | 'veteran_nonservice' | 'physical_disability' | 'developmental_disability' | 'veteran_100' | 'veteran_spouse' | 'veteran_va_home' | 'none';
export interface HomesteadInput { category: HomesteadCategory; birthDate?: string; filingStatus?: 'single' | 'joint'; householdIncome?: number; medicalExpenses?: number; countyNumber?: number; homeValue?: number; annualTax?: number; ownerOccupied?: boolean }

const VETERAN_NO_LIMIT: HomesteadCategory[] = ['veteran_100', 'veteran_spouse', 'veteran_va_home'];

/** The next application year whose June 30 deadline has not passed. */
export function applicationYear(today: string) { const y = Number(today.slice(0, 4)); return today <= `${y}-06-30` ? y : y + 1; }

export function screenHomestead(i: HomesteadInput, today: string) {
  const year = applicationYear(today);
  const reasons: string[] = [], missing: string[] = [];
  const base = { applicationYear: year, fileFrom: `${year}-02-01`, fileBy: `${year}-06-30`, tableYear: HOMESTEAD.tableYear, preliminary: year !== HOMESTEAD.tableYear, source: HOMESTEAD.source };
  const done = (outcome: 'likely' | 'unlikely' | 'need_more_info', nextStep: string, extra: { reliefPercent?: number; estimatedSavings?: number } = {}) => ({ outcome, reasons, missing, nextStep, ...base, ...extra });

  if (i.category === 'none') { reasons.push('The exemption is for people 65 or older, people with qualifying disabilities, and certain veterans or their spouses.'); return done('unlikely', 'Check again if your situation changes.'); }
  if (i.ownerOccupied === false) { reasons.push('You must own and live in the home from January 1 through August 15.'); return done('unlikely', 'Check again once you own and live in the home.'); }
  if (i.ownerOccupied === undefined) missing.push('Whether you own and live in the home');

  if (i.category === 'age65') {
    if (!i.birthDate) missing.push('Date of birth');
    else if (`${Number(i.birthDate.slice(0, 4)) + 65}${i.birthDate.slice(4)}` >= `${year}-01-01`) { reasons.push(`You must turn 65 before January 1, ${year}.`); return done('unlikely', 'Apply for the first year after you turn 65.'); }
  }
  const forms = i.category === 'age65' ? 'Form 458 and Schedule I' : VETERAN_NO_LIMIT.includes(i.category) ? 'Form 458 with your VA certification' : 'Form 458, Schedule I and a disability certification (Form 458B or VA letter)';
  const file = `File ${forms} with your county assessor between February 1 and June 30, ${year}.`;
  if (VETERAN_NO_LIMIT.includes(i.category)) {
    if (missing.length) return done('need_more_info', 'Answer the missing question to finish.');
    reasons.push('This category has no income or home value limit.');
    return done('likely', file, savings(100));
  }
  if (i.category === 'physical_disability') reasons.push('Receiving Social Security disability does not qualify by itself. A medical professional must certify Form 458B.');

  const disability = i.category !== 'age65';
  if (i.householdIncome === undefined) missing.push('Household income'); if (!i.filingStatus) missing.push('Filing status');
  if (!i.countyNumber) missing.push('County'); if (i.homeValue === undefined) missing.push('Assessed home value');
  if (missing.length) return done('need_more_info', 'Answer the missing questions to finish.');

  // Out-of-pocket medical costs above 4% of income are subtracted.
  const income = i.householdIncome! - Math.max(0, (i.medicalExpenses ?? 0) - i.householdIncome! * 0.04);
  const bands = HOMESTEAD.income[disability ? 'disability' : 'age'][i.filingStatus!];
  const percent = bands.find(([upTo]) => income < upTo + 1)?.[1] ?? 0;
  if (!percent) { reasons.push(`Income after medical costs, about $${Math.round(income).toLocaleString('en-US')}, is above the ${HOMESTEAD.tableYear} limit of $${bands[bands.length - 1][0].toLocaleString('en-US')}.`); return done('unlikely', 'Income limits usually change each year, so check again next year.', { reliefPercent: 0 }); }
  const c = county(i.countyNumber!)!;
  const maxValue = disability ? c.maxValueDisability : c.maxValueAge;
  reasons.push(`Your income falls in the ${percent}% relief band.`);
  const over = i.homeValue! - maxValue;
  if (over >= 20_000) { reasons.push(`Your home is $20,000 or more above ${c.name} County's $${maxValue.toLocaleString('en-US')} value limit.`); return done('unlikely', 'Value limits change each year, so check again next year.', { reliefPercent: 0 }); }
  if (over > 0) {
    // 10% off for each $2,500 over the limit. Part steps count in full so the estimate never runs high.
    const cut = Math.ceil(over / 2500) * 10;
    reasons.push(`Your home is above ${c.name} County's $${maxValue.toLocaleString('en-US')} value limit, so the exempt amount drops by about ${cut}%.`);
    const s = savings(percent);
    return done('likely', file, { reliefPercent: percent, estimatedSavings: s.estimatedSavings === undefined ? undefined : Math.round(s.estimatedSavings * (1 - cut / 100)) });
  }
  return done('likely', file, savings(percent));

  function savings(p: number) {
    if (!i.annualTax || !i.homeValue || !i.countyNumber) return { reliefPercent: p };
    const k = county(i.countyNumber)!;
    // Categories without limits exempt the full taxable value.
    const exempt = VETERAN_NO_LIMIT.includes(i.category) ? i.homeValue : Math.min(i.homeValue, disability ? k.maxExemptDisability : k.maxExemptAge);
    return { reliefPercent: p, estimatedSavings: Math.round(i.annualTax * (exempt / i.homeValue) * (p / 100)) };
  }
}

import * as counties from './counties.json';

export interface County { number: number; name: string; averageValue: number; maxExemptAge: number; maxExemptDisability: number; maxValueAge: number; maxValueDisability: number }
export const COUNTIES: County[] = Array.from(counties as unknown as County[]);
export const county = (n: number) => COUNTIES.find((c) => c.number === n);

const DOR = 'https://revenue.nebraska.gov';
export interface TaxYearRules {
  year: number;
  /** Share of school district tax returned as an income tax credit. Null: the credit is not claimed on a return. */
  schoolRate: number | null;
  collegeRate: number;
  forms: { PTC: boolean; PTCX: boolean };
  /** "pending" means the state has not published this year's form, so results are a preview. */
  status: 'published' | 'pending';
  source: string;
}
export const RULES_VERSION = '2026-12-26';
export const TAX_YEARS: TaxYearRules[] = [
  { year: 2022, schoolRate: 0.3, collegeRate: 0.3, forms: { PTC: false, PTCX: true }, status: 'published', source: `${DOR}/sites/revenue.nebraska.gov/files/doc/Form_PTCX_Amended_Nebraska_Property_Tax_Incentive_Act_Credit_Computation_8-838-2022_Final_1.pdf` },
  { year: 2023, schoolRate: 0.3, collegeRate: 0.55, forms: { PTC: true, PTCX: true }, status: 'published', source: `${DOR}/sites/revenue.nebraska.gov/files/doc/tax-forms/2023/incometax/f_PTCX_2023_Final.pdf` },
  { year: 2024, schoolRate: null, collegeRate: 1, forms: { PTC: true, PTCX: true }, status: 'published', source: `${DOR}/sites/default/files/doc/tax-forms/2024/f_PTC.pdf` },
  { year: 2025, schoolRate: null, collegeRate: 1, forms: { PTC: true, PTCX: true }, status: 'published', source: `${DOR}/sites/default/files/doc/tax-forms/2025/f_PTC.pdf` },
  { year: 2026, schoolRate: null, collegeRate: 1, forms: { PTC: false, PTCX: false }, status: 'pending', source: `${DOR}/about/nebraska-property-tax-credit` },
];
export const taxYear = (y: number) => TAX_YEARS.find((t) => t.year === y);

/** Credits the county already subtracts from the 2026 bill. Shown so nobody tries to claim them again. */
export const BILL_CREDITS = { taxYear: 2026, perHundredThousand: 118.87, perHundredThousandAgland: 142.64,
  source: `${DOR}/sites/default/files/doc/news-release/pad/2026/NewsRelease_2026_Real_Property_Tax_Credit_and_School_Dist_Prop_Tax_Relief_Credit.pdf` };

/** Upper income bound (whole dollars) for each level of homestead relief. */
type Bands = [upTo: number, percent: number][];
export const HOMESTEAD = {
  tableYear: 2026,
  source: `${DOR}/sites/default/files/doc/pad/homestead/2026%20Income%20Table.pdf`,
  guide: `${DOR}/sites/default/files/doc/pad/homestead/Homestead%20Exemption%20Information%20Guide.pdf`,
  helpline: '888-475-5101',
  income: {
    age: {
      single: [[37000, 100], [38900, 90], [40800, 80], [42700, 70], [44700, 60], [46600, 50], [48500, 40], [50400, 30], [52400, 20], [54300, 10]] as Bands,
      joint: [[43400, 100], [45800, 90], [48100, 80], [50400, 70], [52800, 60], [55100, 50], [57500, 40], [59800, 30], [62100, 20], [64500, 10]] as Bands,
    },
    disability: {
      single: [[41600, 100], [43600, 90], [45500, 80], [47400, 70], [49300, 60], [51300, 50], [53200, 40], [55100, 30], [57000, 20], [59000, 10]] as Bands,
      joint: [[47700, 100], [50000, 90], [52400, 80], [54700, 70], [57000, 60], [59400, 50], [61700, 40], [64100, 30], [66400, 20], [68700, 10]] as Bands,
    },
  },
};

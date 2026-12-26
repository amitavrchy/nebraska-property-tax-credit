export const APP = 'Nebraska Property Tax Credit';
export interface TaxYear { year: number; schoolRate: number | null; collegeRate: number; forms: { PTC: boolean; PTCX: boolean }; status: 'published' | 'pending'; source: string }
export interface Rules { version: string; taxYears: TaxYear[]; billCredits: { taxYear: number; perHundredThousand: number; perHundredThousandAgland: number; source: string }; homestead: { tableYear: number; source: string; guide: string }; fees: { filingCents: number; cpaPlanCents: number }; lookupTool: string }
export interface County { number: number; name: string }
export interface Line { propertyTaxYear: number; countyNumber: number; parcelId: string; schoolTax: number; collegeTax: number }
export interface Window { formType: 'PTC' | 'PTCX'; claimBy: string | null; open: boolean; formAvailable: boolean; note: string }
export interface Estimate { taxYear: number; lines: Line[]; schoolTotal: number; collegeTotal: number; schoolCredit: number; collegeCredit: number; totalCredit: number; schoolRate: number | null; collegeRate: number; preliminary: boolean; ignoredSchoolTax: boolean; window: Window; source: string }
export interface Taxpayer { firstName: string; lastName: string; spouseFirstName?: string; spouseLastName?: string; address: string; city: string; state: string; zip: string }
export type FilingState = 'draft' | 'ready' | 'submitted' | 'accepted' | 'rejected';
export interface Filing { id: string; ownerId: string; clientId: string | null; taxYear: number; formType: 'PTC' | 'PTCX'; taxpayerName: string; taxpayer: Taxpayer; originalFiledOn: string | null; claimBy: string | null; lines: Line[]; schoolCredit: number; collegeCredit: number; totalCredit: number; status: FilingState; submittedOn: string | null; submissionNote: string | null; formFileId: string | null; paidAt: string | null; window: Window; daysLeft: number | null; disclaimer: string }
export interface Doc { id: string; ocrStatus: 'pending' | 'done' | 'failed' | 'manual'; extracted: Partial<Line> | null; createdAt: string; url?: string }
export interface Checkout { paymentId: string; url: string; amountCents: number; label: string; simulated: boolean }
/** What a person types, before it becomes numbers. */
export interface DraftLine { key: string; propertyTaxYear: string; countyNumber: string; parcelId: string; schoolTax: string; collegeTax: string }
export interface Draft { taxYear: string; filed: '' | 'yes' | 'no'; originalFiledOn: string; lines: DraftLine[]; taxpayer: Taxpayer; clientId?: string }

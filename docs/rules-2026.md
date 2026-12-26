# Nebraska property tax credit and homestead rules

Checked on December 26, 2026 against the Nebraska Department of Revenue (DOR) pages and forms listed at the end. Every rate and limit below is in [tax-years.ts](../backend/src/rules/tax-years.ts) with its tax year and source. Change it there, not in the screens.

This is a developer's reading of the forms. A Nebraska tax professional should confirm it before the first paid filing.

## What changed, and why it matters for this product

Until tax year 2023, homeowners missed the credit because it took a separate form. A 2024 law (LB 34) moved the **school district part onto the property tax bill**, so from tax year 2024 the county subtracts it and there is nothing to claim.

What can still be claimed:

| Tax year | School district tax | Community college tax | Where to claim |
|---|---|---|---|
| 2022 | 30% | 30% | Form PTCX, only while the three-year window is open |
| 2023 | 30% | 55% | Form PTCX for most people |
| 2024 | On the bill already | 100% | Form PTC with the return, or PTCX after filing |
| 2025 | On the bill already | 100% | Form PTC with the return, or PTCX after filing |
| 2026 | On the bill already | 100%, preview only | The state has not published the 2026 form |

- **The three-year window.** The PTCX instructions allow three years from the date the original Form 1040N was filed. A 2023 return filed in spring 2024 can be corrected until spring 2027, so the largest remaining credit closes for most people around **April 2027**.
- **2020 and 2021** are closed for people who filed on time. The app does not offer them.
- **Never filed.** If someone never filed the original return, the app gives no date and sends them to DOR.
- **2026.** DOR usually has the tax data in late January. The app marks 2026 results as a preview and will not make a form for it.

On 2026 bills the automatic credit is $118.87 for each $100,000 of value ($142.64 for agricultural land). The app shows this so that nobody claims it a second time.

## Form details the app relies on

- Amounts are whole dollars; 50 cents rounds up.
- Bond payments do not count toward the school or college amount.
- Parcel IDs are 9 or 10 digits. Lancaster County uses 13 digits with dashes, like `17-12-345-678-000`.
- Taxes that were five or more years delinquent when paid do not qualify.
- Form PTCX is mailed on paper: Nebraska Department of Revenue, PO Box 98911, Lincoln NE 68509-8911. We found no public way for an outside app to send it electronically, so the app fills the form and the owner signs and mails it.
- The form asks for a Social Security number. The app never collects it. The owner writes it on the printed form.

## Homestead exemption, 2026 table

- File Form 458 with the **county assessor** between February 1 and June 30. (In 2026, February 1 fell on a Sunday, so the state's window opened February 2.) DOR helpline: 888-475-5101.
- The person must own and live in the home from January 1 through August 15.
- Age category: 65 before January 1 of the application year.
- Income limits, after subtracting out-of-pocket medical costs above 4% of income:

| Category | Full relief up to | Some relief up to |
|---|---|---|
| Age 65, single | $37,000 | $54,300 |
| Age 65, married | $43,400 | $64,500 |
| Disability, single | $41,600 | $59,000 |
| Disability, married | $47,700 | $68,700 |

- The home value limit differs by county. All 93 counties are in [counties.json](../backend/src/rules/counties.json). Each $2,500 over the limit takes 10% off, and $20,000 over ends the exemption.
- Veterans with a 100% service-connected disability, certain surviving spouses, and owners of homes the VA helped pay for have no income or value limit.
- Social Security disability alone is not enough. Form 458B needs a medical professional's certification.

The app answers "likely", "unlikely" or "need more information" and never promises approval. The county assessor and DOR decide. After June 30, 2026 the app screens for 2027 with the 2026 table and says so.

## Address to parcel lookup

DOR has a [public lookup tool](https://ndr-1107parcel.ne.gov/parcellookup/faces/search.xhtml) with the school and college tax for each parcel. We found no documented API and did not scrape it. The app links to it, reads a photo of the tax statement, and accepts typed amounts.

## Yearly update

1. In late January, download the new Form PTC and PTCX and check the rates and the three-year wording.
2. Add the year to `TAX_YEARS`, put the forms in `backend/src/assets/forms`, and run the form tests. They fail if the state renamed a field.
3. Replace the homestead income table and `counties.json` when DOR publishes them.
4. Change `RULES_VERSION`. Every claim stores the version it was calculated with.

## Sources

- [Nebraska property tax credit](https://revenue.nebraska.gov/about/nebraska-property-tax-credit)
- [Form PTC 2024](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2024/f_PTC.pdf), [Form PTC 2025](https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/2025/f_PTC.pdf)
- [Form PTCX 2023](https://revenue.nebraska.gov/sites/revenue.nebraska.gov/files/doc/tax-forms/2023/incometax/f_PTCX_2023_Final.pdf), [Form PTCX 2022](https://revenue.nebraska.gov/sites/revenue.nebraska.gov/files/doc/Form_PTCX_Amended_Nebraska_Property_Tax_Incentive_Act_Credit_Computation_8-838-2022_Final_1.pdf)
- [2026 credit announcement](https://revenue.nebraska.gov/sites/default/files/doc/news-release/pad/2026/NewsRelease_2026_Real_Property_Tax_Credit_and_School_Dist_Prop_Tax_Relief_Credit.pdf)
- [Homestead information guide](https://revenue.nebraska.gov/sites/default/files/doc/pad/homestead/Homestead%20Exemption%20Information%20Guide.pdf), [2026 income table](https://revenue.nebraska.gov/sites/default/files/doc/pad/homestead/2026%20Income%20Table.pdf)

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, saveBlob } from '../kit/api';
import { money, plural, shortDay } from '../kit/format';
import { useAction, useTitle } from '../kit/hooks';
import { Button, FileDrop, Notice, Problem } from '../kit/ui';
import { APP } from '../types';

interface Report { rows: number; filings: { rows: number[]; name: string; taxYear: number; formType: string; claimBy: string | null; totalCredit: number }[]; errors: { row: number; message: string }[]; totalCredit: number; committed: boolean }
const COLUMNS = 'reference,first_name,last_name,spouse_first_name,spouse_last_name,email,address,city,state,zip,tax_year,original_filed_on,county,parcel_id,property_tax_year,school_tax,college_tax';
const SAMPLE = `${COLUMNS}\r\nC-1001,Joe,Pear,,,,100 Example St,Lincoln,NE,68508,2023,2024-04-10,Lancaster,17-12-345-678-000,2022,3000.00,240.00\r\n`;
export default function CpaImport() {
  useTitle('Import claims', APP);
  const [file, setFile] = useState<File>(), [r, setR] = useState<Report>();
  const check = useAction(async (f: File) => { setFile(f); setR(undefined); setR(await api.upload<Report>('/v1/cpa/import', f)); });
  const commit = useAction(async () => setR(await api.upload<Report>('/v1/cpa/import?commit=true', file!)));
  return <><header className="stack"><h1>Import claims</h1><p>Use a CSV file with one row per parcel. Rows with the same reference and tax year become one claim. Nothing is saved until you confirm. Leave Social Security numbers out of the file.</p><div><Button onClick={() => saveBlob(new Blob([SAMPLE], { type: 'text/csv' }), 'claims-template.csv')}>Download the template</Button></div></header>
    {!r?.committed && <FileDrop accept=".csv,text/csv" busy={check.busy} onFile={(f) => check.run(f)} label={file ? `Choose another file (now: ${file.name})` : 'Choose a CSV file'} hint="Or drop it here" />}<Problem error={check.error ?? commit.error} />
    {r && <section className="stack" aria-live="polite">{r.committed ? <Notice tone="good" title={`${plural(r.filings.length, 'claim')} imported`} action={<Link className="btn" to="/cpa">See the claims</Link>} /> : r.errors.length ? <Notice tone="bad" title={`${plural(r.errors.length, 'row')} to fix`}>Correct these rows in your file, then upload it again. Nothing was saved.</Notice>
      : <Notice tone="good" title={`${plural(r.rows, 'row')} checked, no problems`} action={<Button kind="primary" busy={commit.busy} onClick={() => commit.run()}>Save {plural(r.filings.length, 'claim')}</Button>}>Together worth an estimated {money(r.totalCredit)}.</Notice>}
      {r.errors.length > 0 && <div className="table-wrap"><table><thead><tr><th>Row</th><th>Problem</th></tr></thead><tbody>{r.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.message}</td></tr>)}</tbody></table></div>}
      {r.filings.length > 0 && <div className="table-wrap"><table><thead><tr><th>Taxpayer</th><th>Year</th><th>Form</th><th>Parcels</th><th>Mail by</th><th className="num">Estimated credit</th></tr></thead><tbody>{r.filings.map((f, i) => <tr key={i}><th scope="row">{f.name}</th><td>{f.taxYear}</td><td>{f.formType}</td><td>{f.rows.length}</td><td>{f.claimBy ? shortDay(f.claimBy) : 'With the return'}</td><td className="num">{money(f.totalCredit)}</td></tr>)}</tbody></table></div>}</section>}</>;
}

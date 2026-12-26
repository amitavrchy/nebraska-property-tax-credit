import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { amount, loadRules, saveStart, wholeDollars, yearTint } from '../data';
import { useAuth } from '../kit/auth';
import { DemoDoors } from '../kit/demo';
import { money, percent } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import { Button, Failure, Input, Loaded } from '../kit/ui';
import { APP, Rules } from '../types';

/** One township drawn the way county plat books draw it: square sections, split into quarters and farmsteads. */
function Plat() {
  const cells = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [], colors = ['#f4d35e', '#b9d8a8', '#f2b8b0', '#bcd9e6'];
    // A fixed sequence keeps the map the same on every visit.
    let s = 7; const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < 5; r++) for (let q = 0; q < 10; q++) {
      const x = q * 160, y = r * 160, k = next(), c = () => colors[Math.floor(next() * 4)];
      if (k < 0.25) out.push({ x, y, w: 160, h: 160, c: c() });
      else if (k < 0.5) out.push({ x, y, w: 80, h: 160, c: c() }, { x: x + 80, y, w: 80, h: 160, c: c() });
      else if (k < 0.7) out.push({ x, y, w: 160, h: 80, c: c() }, { x, y: y + 80, w: 160, h: 80, c: c() });
      else { const j = next() < 0.5; out.push({ x, y, w: 80, h: 80, c: c() }, { x: x + 80, y, w: 80, h: 80, c: c() }, { x, y: y + 80, w: 80, h: 80, c: c() }); if (j) out.push({ x: x + 80, y: y + 80, w: 40, h: 80, c: c() }, { x: x + 120, y: y + 80, w: 40, h: 80, c: c() }); else out.push({ x: x + 80, y: y + 80, w: 80, h: 80, c: c() }); }
    }
    return out;
  }, []);
  return <svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {cells.map((c, i) => <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} fill={c.c} fillOpacity=".62" stroke="#5d6f68" strokeWidth="1" />)}
    <g stroke="#fff" strokeWidth="9">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => <path key={i} d={`M${i * 160} 0V800`} />)}{[1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${i * 160}H1600`} />)}</g>
    <path d="M-20 610C180 560 260 690 430 640S700 480 900 540s260 150 420 90 200-120 320-100" fill="none" stroke="#7fb3cb" strokeWidth="26" strokeLinecap="round" />
  </svg>;
}

function Statement({ rules }: { rules: Rules }) {
  const years = rules.taxYears.filter((y) => y.status === 'published').sort((a, b) => b.year - a.year);
  const [year, setYear] = useState('2023'), [school, setSchool] = useState('2400'), [college, setCollege] = useState('210');
  const go = useNavigate(), { user } = useAuth();
  const y = years.find((x) => String(x.year) === year)!, s = amount(school) || 0, c = amount(college) || 0;
  const sc = wholeDollars(wholeDollars(s) * (y.schoolRate ?? 0)), cc = wholeDollars(wholeDollars(c) * y.collegeRate);
  const start = () => { saveStart({ taxYear: year, schoolTax: school, collegeTax: college }); go(user ? '/filings/new' : '/register', { state: { from: '/filings/new' } }); };
  return <section className="statement" aria-label="Credit calculator">
    <header><h2>Your tax statement</h2><div className="field"><label htmlFor="cy">Taxes paid in</label><select id="cy" className="input" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((x) => <option key={x.year}>{x.year}</option>)}</select></div></header>
    <div className="statement-row other"><span>County, city, fire, NRD and others</span><span>No credit</span></div>
    <div className={`statement-row ${y.schoolRate ? 'mark' : 'other'}`} style={{ '--tint': 'var(--plat-yellow)' } as React.CSSProperties}><label htmlFor="cs">School district<small>{y.schoolRate ? `${percent(y.schoolRate)} comes back` : 'Already taken off your tax bill'}</small></label>
      {y.schoolRate ? <Input id="cs" inputMode="decimal" before="$" value={school} onChange={setSchool} /> : <span>Nothing to claim</span>}</div>
    <div className="statement-row mark" style={{ '--tint': 'var(--plat-green)' } as React.CSSProperties}><label htmlFor="cc">Community college<small>{percent(y.collegeRate)} comes back</small></label><Input id="cc" inputMode="decimal" before="$" value={college} onChange={setCollege} /></div>
    <output htmlFor="cy cs cc"><span>Estimated {year} credit</span><strong>{money(sc + cc)}</strong></output>
    <footer><Button kind="primary" onClick={start}>Start my {year} claim</Button><p className="hint">Leave out school or college bond taxes. The state does not count them.</p></footer>
  </section>;
}

export default function Landing() {
  useTitle('Check what you can still claim', APP);
  const rules = useLoad(loadRules, []);
  return <main id="main">
    <div className="hero"><Plat /><div className="hero-in">
      <div className="pitch"><h1>Own land in Nebraska? You may still have a 2023 credit to claim.</h1>
        <p>The state returned 30% of school taxes and 55% of community college taxes paid in 2023, but only to owners who claimed it. You have three years from the day you filed your 2023 return.</p>
        <p>Enter the amounts from your statement to see an estimate. Then we fill in the state's own form for you to sign and mail.</p></div>
      {rules.data ? <Statement rules={rules.data} /> : rules.error ? <Failure error={rules.error} retry={rules.reload} /> : <div className="statement" style={{ minHeight: '24rem' }} />}
    </div></div>
    <div className="page">
      <DemoDoors />
      <section className="stack"><h2>What each year still offers</h2><Loaded from={rules}>{(r) => <><div className="table-wrap"><table className="years"><thead><tr><th>Taxes paid in</th><th>School tax returned</th><th>College tax returned</th><th>Last day to claim</th></tr></thead><tbody>
        {[...r.taxYears].sort((a, b) => b.year - a.year).map((y) => <tr key={y.year}><th scope="row" style={{ background: yearTint(y.year) }}>{y.year}</th><td data-label="School tax">{y.schoolRate ? percent(y.schoolRate) : 'Taken off your bill already'}</td><td data-label="College tax">{percent(y.collegeRate)}{y.status === 'pending' && ' (last year’s rate)'}</td><td data-label="Last day">{y.status === 'pending' ? 'The state has not published this form yet' : `Around April ${y.year + 4} if you filed on time`}</td></tr>)}</tbody></table></div>
        <p className="hint">The window is three years from the day you filed that year’s return, so a late return has a later last day. From 2024 on, the school credit comes off your property tax bill by itself. In {r.billCredits.taxYear} that is about {money(r.billCredits.perHundredThousand, true)} for each $100,000 of assessed value (<a href={r.billCredits.source}>state notice</a>). Nobody needs to file for it, and nobody should charge you for it.</p></>}</Loaded></section>
      <div className="split">
        <section className="stack"><h2>65 or older, disabled, or a veteran?</h2><p>The homestead exemption can cut most of the tax on your home. Answer a few questions to see if it is worth applying. It is free and we save nothing.</p><div><Link className="btn" to="/homestead">Check homestead exemption</Link></div></section>
        <section className="stack"><h2>Preparing returns for clients?</h2><p>Upload one spreadsheet with a row per parcel. You get a filled Form PTC or PTCX for every client, sorted by the claims that expire first.</p><div><Link className="btn" to="/register?role=CPA">Create a firm account</Link></div></section>
      </div>
    </div></main>;
}

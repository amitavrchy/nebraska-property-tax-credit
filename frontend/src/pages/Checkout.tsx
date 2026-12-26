import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../kit/api';
import { useAction, useTitle } from '../kit/hooks';
import { Button, Notice, Problem } from '../kit/ui';
import { APP } from '../types';

/** Stands in for the card page while no payment provider is connected. No card details are ever asked for here. */
export default function Checkout() {
  useTitle('Test payment', APP);
  const { id } = useParams(), go = useNavigate();
  const pay = useAction(async () => { const r = await api.post<{ kind: string; filingId: string | null }>(`/v1/payments/${id}/simulate`); go(r.filingId ? `/filings/${r.filingId}` : '/cpa', { replace: true }); });
  return <div className="stack narrow"><h1>Test payment</h1><Notice tone="warn" title="No money moves">Payments are in test mode. This page takes the place of the secure card page until a payment provider is connected.</Notice><Problem error={pay.error} /><div className="actions"><Button kind="primary" busy={pay.busy} onClick={() => pay.run()}>Mark as paid</Button><Button onClick={() => go(-1)}>Go back</Button></div></div>;
}

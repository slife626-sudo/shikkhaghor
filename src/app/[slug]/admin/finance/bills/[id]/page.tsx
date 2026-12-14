import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { ShareButtons } from '@/components/ShareButtons';
import { SubmitButton } from '@/components/SubmitButton';
import { loadBill } from '@/lib/bills';
import { takaInWords } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { shareFor } from '@/lib/share';
import { PAYMENT_METHODS, term } from '@/lib/terms';
import { cancelBillAction, takeBillPayment, voidBillReceipt } from '../actions';

export const metadata = { title: 'বিল' };

export default async function BillPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; e?: string; r?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const r = await loadBill(inst.id, id);
  if (!r) notFound();
  const { b, p, pays, who } = r;
  const base = `${instBase(slug)}/admin/finance/bills`;
  const due = Math.max(0, b.amount - b.paid);
  const active = pays.filter(({ x }) => !x.voidedAt);
  const share = await shareFor(inst, 'b', b.id);
  const last = sp.r ? await shareFor(inst, 'r', sp.r) : null;

  return (
    <main className="page">
      <div className="row noprint">
        <Link className="btn" href={base}>← বিলের তালিকা</Link>
        <PrintButton />
        {share && <ShareButtons doc={share.doc} phone={share.phone} link={share.link} label="বিল WhatsApp-এ" />}
      </div>
      {sp.ok && <p className="alert ok noprint">{sp.ok} {last && <span style={{ marginLeft: 8 }}><ShareButtons doc={last.doc} phone={last.phone} link={last.link} label="রসিদ WhatsApp-এ" /></span>}</p>}
      {sp.e && <p className="alert bad noprint">{sp.e}</p>}

      <div className="paper" style={{ position: 'relative' }}>
        {b.status !== 'open' && <div aria-hidden="true" style={{ position: 'absolute', top: '40%', left: 0, right: 0, textAlign: 'center', transform: 'rotate(-12deg)', fontSize: 56, fontWeight: 700, color: b.status === 'paid' ? 'rgba(0,120,60,.25)' : 'rgba(200,0,0,.3)', pointerEvents: 'none' }}>{b.status === 'paid' ? 'পরিশোধিত' : 'বাতিল'}</div>}
        <div className="ph"><b>{inst.name}</b>{inst.address}{inst.phone ? ` · ফোন ${bn(inst.phone)}` : ''}<br /><span>বিল</span></div>
        <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
          <tr><td>বিল নং: <b>{b.billNo}</b></td><td className="r">তারিখ: <b>{bnDate(b.date)}</b></td></tr>
          <tr><td>যাঁর নামে: <b>{p.name}</b>{p.phone ? ` · ${bn(p.phone)}` : ''}</td><td className="r">{b.dueDate ? <>শেষ তারিখ: <b>{bnDate(b.dueDate)}</b></> : null}</td></tr>
          {p.address && <tr><td colSpan={2}>ঠিকানা: {p.address}</td></tr>}
        </tbody></table>
        <table>
          <thead><tr><th>বিবরণ</th><th>পরিমাণ</th><th className="r">টাকা</th></tr></thead>
          <tbody>
            {b.lines.map((l, i) => <tr key={i}><td>{l.label}</td><td>{l.qty}</td><td className="r">{taka(l.amount)}</td></tr>)}
            <tr><td colSpan={2}><b>মোট</b></td><td className="r"><b>{taka(b.amount)}</b></td></tr>
            <tr><td colSpan={2}>পরিশোধিত</td><td className="r">{taka(b.paid)}</td></tr>
            <tr><td colSpan={2}><b>বকেয়া</b></td><td className="r"><b>{taka(due)}</b></td></tr>
          </tbody>
        </table>
        <p className="sm">কথায়: <b>{takaInWords(b.amount)}</b> · খাত: {b.category}</p>
        {b.note && <p className="sm">{b.note}</p>}
        {b.cancelReason && <p className="sm bad">বাতিলের কারণ: {b.cancelReason}</p>}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>প্রস্তুতকারী{who ? ` (${who})` : ''}</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{term(inst.type, inst.site).head}</span>
        </div>
      </div>

      {b.status === 'open' && (
        <form className="card noprint" action={takeBillPayment.bind(null, slug, b.id)}>
          <h2>টাকা আদায়</h2>
          <div className="fg">
            <label>টাকা<input name="amount" inputMode="numeric" defaultValue={due} required /></label>
            <label>মাধ্যম<select name="method">{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>TrxID / চেক নং<input name="trxId" /></label>
            <label>তারিখ<input name="paidOn" type="date" defaultValue={todayBD()} max={todayBD()} /></label>
            <label>নোট<input name="note" /></label>
          </div>
          <div className="actions"><SubmitButton>আদায় ও রসিদ</SubmitButton></div>
        </form>
      )}

      <div className="card noprint">
        <h2>আদায়ের রসিদ</h2>
        <div className="list">
          {pays.map(({ x, who: w }) => (
            <div key={x.id} style={{ alignItems: 'center' }}>
              <span>
                <Link href={`${base}/receipt/${x.id}`}><b>{x.receiptNo}</b></Link> · {bnDate(x.paidOn)} · {x.method} · {x.voidedAt ? <s>{taka(x.amount)}</s> : <b>{taka(x.amount)}</b>}
                {x.voidedAt && <span className="chip">বাতিল</span>}<br />
                <small className="mute">আদায় করেছেন {w ?? '—'}{x.voidReason ? ` · কারণ: ${x.voidReason}` : ''}</small>
              </span>
              {!x.voidedAt && canVoid && (
                <form action={voidBillReceipt.bind(null, slug, b.id, x.id)} className="row" style={{ gap: 6, flexWrap: 'nowrap', flex: 'none' }}>
                  <input name="reason" placeholder="বাতিলের কারণ" required minLength={3} style={{ width: 170 }} aria-label="বাতিলের কারণ" />
                  <SubmitButton className="btn s d">বাতিল</SubmitButton>
                </form>
              )}
            </div>
          ))}
          {!pays.length && <p className="mute">এখনো কোনো টাকা আদায় হয়নি।</p>}
        </div>
      </div>

      {canVoid && b.status !== 'cancelled' && !active.length && (
        <form className="card noprint" action={cancelBillAction.bind(null, slug, b.id)} style={{ borderColor: '#f0c4c2' }}>
          <h2 className="bad">বিল বাতিল</h2>
          <div className="row">
            <label className="lb" style={{ flex: '1 1 260px' }}>কারণ<input name="reason" required minLength={3} placeholder="যেমন: ভুল বিল / অনুষ্ঠান বাতিল" /></label>
            <SubmitButton className="btn d">বিল বাতিল করুন</SubmitButton>
          </div>
        </form>
      )}
    </main>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { db } from '@/db';
import { finAccounts } from '@/db/schema-finance';
import { eq } from 'drizzle-orm';
import { loadDonation, loadLedger, loadPayment, loadTransfer } from '@/lib/fin-edit';
import { safeBack } from '@/lib/fin-edit-engine';
import { bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { PAYMENT_METHODS } from '@/lib/terms';
import { LinesEditor } from '@/components/LinesEditor';
import { saveEdit, trashRecord, type EditKind } from '../../actions';

export const metadata = { title: 'লেনদেন সম্পাদনা' };
const FUND = { lillah: 'লিল্লাহ', zakat: 'যাকাত', sadaqah: 'সদকা', general: 'সাধারণ দান' } as const;
const TITLE: Record<EditKind, string> = { ledger: 'আয়-ব্যয় / ভাউচার', transfer: 'স্থানান্তর', donation: 'দান', payment: 'ফি-র রসিদ' };

export default async function EditTx({ params, searchParams }: {
  params: Promise<{ slug: string; kind: string; id: string }>; searchParams: Promise<{ ok?: string; e?: string; back?: string }>;
}) {
  const { slug, kind: k, id } = await params;
  const sp = await searchParams;
  if (!(k in TITLE)) notFound();
  const kind = k as EditKind;
  const { inst, canEdit, canVoid, cfg } = await permsFor(slug, ['admin', 'accountant']);
  const fin = `${instBase(slug)}/admin/finance`;
  const today = todayBD();

  // ফর্মগুলো শেষে কোথায় ফিরবে
  const defaultBack = kind === 'ledger' ? `${fin}/vouchers` : kind === 'donation' ? `${instBase(slug)}/admin/lillah` : `${fin}/cashbook`;

  let body: React.ReactNode = null, summary = '', voidable = true, note = '';
  const Method = ({ v }: { v: string }) => (
    <label>মাধ্যম<select name="method" defaultValue={v}>{[...new Set([v, ...PAYMENT_METHODS])].map((m) => <option key={m}>{m}</option>)}</select></label>
  );

  if (kind === 'ledger') {
    const r = await loadLedger(inst.id, id);
    if (!r) return <Gone slug={slug} />;
    const { e, v } = r;
    summary = `${v ? v.voucherNo + ' · ' : ''}${e.type === 'income' ? 'আয়' : 'ব্যয়'} · ${e.category} · ${taka(e.amount)} · ${bnDate(e.entryDate)}`;
    if (r.salary) { voidable = false; note = 'এটা বেতন-ভাতার ভাউচার। বদলাতে বা বাতিল করতে হিসাব কেন্দ্র → বেতন-ভাতা থেকে "পরিশোধ বাতিল" করুন।'; }
    if (r.billId) { voidable = false; note = 'এটা বিলের টাকা আদায়ের আয়। বদলাতে বা বাতিল করতে বিলের পাতা থেকে সেই রসিদ বাতিল করুন।'; }
    const lined = Boolean(v) && (cfg.finance.voucherLines || Boolean(r.items?.lines.length));
    body = !r.salary && !r.billId && (
      <div className="fg">
        <label>ধরন<select name="type" defaultValue={e.type} disabled={Boolean(v)}><option value="expense">ব্যয়</option><option value="income">আয়</option></select></label>
        {v && <input type="hidden" name="type" value={e.type} />}
        <label>খাত<input name="category" defaultValue={e.category} required minLength={2} /></label>
        {!lined && <label>টাকা<input name="amount" inputMode="numeric" defaultValue={e.amount} required /></label>}
        <label>তারিখ<input name="date" type="date" defaultValue={e.entryDate} max={today} required /></label>
        <Method v={e.method} />
        {v && <label>প্রাপক / প্রদানকারী<input name="payee" defaultValue={v.payee ?? ''} /></label>}
        <label>বিবরণ<input name="note" defaultValue={e.note ?? ''} /></label>
        {lined && <LinesEditor initial={r.items?.lines.length ? r.items.lines : [{ label: e.note || e.category, qty: '', amount: e.amount }]} />}
        {r.items?.fileUrl && <p className="sm" style={{ margin: 0 }}>বিলের ছবি: <a href={r.items.fileUrl} target="_blank" rel="noopener noreferrer">দেখুন</a></p>}
      </div>
    );
  } else if (kind === 'transfer') {
    const t = await loadTransfer(inst.id, id);
    if (!t) return <Gone slug={slug} />;
    const accs = await db.select().from(finAccounts).where(eq(finAccounts.institutionId, inst.id));
    const name = new Map(accs.map((a) => [a.id, a.name]));
    summary = `${name.get(t.fromAccountId) ?? '?'} → ${name.get(t.toAccountId) ?? '?'} · ${taka(t.amount)} · ${bnDate(t.date)}`;
    body = (
      <div className="fg">
        <label>যে হিসাব থেকে<select name="from" defaultValue={t.fromAccountId}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>যে হিসাবে<select name="to" defaultValue={t.toAccountId}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>টাকা<input name="amount" inputMode="numeric" defaultValue={t.amount} required /></label>
        <label>তারিখ<input name="date" type="date" defaultValue={t.date} max={today} required /></label>
        <label>নোট<input name="note" defaultValue={t.note ?? ''} /></label>
      </div>
    );
  } else if (kind === 'donation') {
    const d = await loadDonation(inst.id, id);
    if (!d) return <Gone slug={slug} />;
    summary = `${d.receiptNo} · ${d.donorName} · ${FUND[d.fund]} · ${taka(d.amount)} · ${bnDate(d.receivedOn)}`;
    body = (
      <div className="fg">
        <label>দাতার নাম<input name="donorName" defaultValue={d.donorName} required minLength={2} /></label>
        <label>তহবিল<select name="fund" defaultValue={d.fund}>{Object.entries(FUND).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}</select></label>
        <label>টাকা<input name="amount" inputMode="numeric" defaultValue={d.amount} required /></label>
        <Method v={d.method} />
        <label>TrxID / চেক নং<input name="trxId" defaultValue={d.trxId ?? ''} /></label>
        <label>তারিখ<input name="date" type="date" defaultValue={d.receivedOn} max={today} required /></label>
        <label>নোট<input name="note" defaultValue={d.note ?? ''} /></label>
      </div>
    );
  } else {
    const r = await loadPayment(inst.id, id);
    if (!r) return <Gone slug={slug} />;
    const { p, voided } = r;
    summary = `${p.receiptNo} · ${voided ? `বাতিল (আগে ${taka(voided.originalAmount)})` : taka(p.amount)} · ${bnDate(p.paidOn)}`;
    if (voided) {
      voidable = false;
      note = `এই রসিদ বাতিল করা হয়েছে — কারণ: ${voided.reason}। ফেরত আনতে "বাতিল তালিকা" দেখুন।`;
    } else note = 'রসিদের টাকা এখান থেকে বদলানো যায় না (কোন বিলে কত গেছে তা ঠিক রাখতে)। টাকা ভুল হলে রসিদটি বাতিল করে নতুন করে আদায় নিন।';
    body = !voided && (
      <div className="fg">
        <label>তারিখ<input name="date" type="date" defaultValue={p.paidOn} max={today} required /></label>
        <Method v={p.method} />
        <label>TrxID<input name="trxId" defaultValue={p.trxId ?? ''} /></label>
        <label>নোট<input name="note" defaultValue={p.note ?? ''} /></label>
      </div>
    );
  }

  const back = safeBack(sp.back, defaultBack);
  return (
    <>
      <PageHead title={`${TITLE[kind]} — সংশোধন`} sub={summary}>
        <Link className="btn" href={back}>← ফিরে যান</Link>
      </PageHead>
      <main className="page" style={{ maxWidth: 900 }}>
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {note && <p className="alert">{note}</p>}
        {!canEdit && !canVoid && <p className="alert">এই লেনদেন বদলানো বা বাতিলের অনুমতি আপনার নেই। মূল অ্যাডমিন কনফিগারেশন → অনুমতি থেকে দিতে পারেন।</p>}

        {canEdit && body && (
          <form className="card" action={saveEdit.bind(null, slug, kind, id)}>
            <h2>সংশোধন</h2>
            <input type="hidden" name="back" value={back} />
            {body}
            <p className="sm mute">সেভ করলে আগের মান আর কে বদলালেন — দুটোই হিসাব কেন্দ্রের অডিট লগে থেকে যায়।</p>
            <div className="actions"><SubmitButton>সংশোধন সেভ করুন</SubmitButton></div>
          </form>
        )}

        {canVoid && voidable && (
          <form className="card" action={trashRecord.bind(null, slug, kind, id)} style={{ borderColor: '#f0c4c2' }}>
            <h2 className="bad">বাতিল করুন</h2>
            <input type="hidden" name="back" value={back} />
            <p className="sm">
              {kind === 'payment'
                ? 'বাতিল করলে টাকা আবার বকেয়ায় ফেরে, রসিদটা "বাতিল" দেখায়, নম্বর থেকে যায়। ফেরত দেওয়া টাকা আলাদা ব্যয় ভাউচারে লিখুন।'
                : 'বাতিল করলে এটা সব হিসাব, রিপোর্ট আর ক্যাশ বুক থেকে বাদ যায়, কিন্তু মুছে যায় না — "বাতিল তালিকা"-য় কারণসহ থাকে, দরকারে ফেরত আনা যায়।'}
            </p>
            <div className="row">
              <label className="lb" style={{ flex: '1 1 260px' }}>বাতিলের কারণ<input name="reason" required minLength={3} maxLength={200} placeholder="যেমন: ভুল করে দুবার লেখা হয়েছিল" /></label>
              <SubmitButton className="btn d">বাতিল করুন</SubmitButton>
            </div>
          </form>
        )}

        <p className="sm mute">
          <Link href={`${fin}/trash`}>বাতিল তালিকা</Link>{' · '}<Link href={`${fin}/audit`}>অডিট লগ</Link>
        </p>
      </main>
    </>
  );
}

function Gone({ slug }: { slug: string }) {
  const fin = `${instBase(slug)}/admin/finance`;
  return (
    <>
      <PageHead title="লেনদেন পাওয়া যায়নি" />
      <main className="page">
        <p className="alert">এই লেনদেনটি নেই — হয়তো বাতিল করা হয়েছে। <Link href={`${fin}/trash`}>বাতিল তালিকা দেখুন</Link>।</p>
      </main>
    </>
  );
}

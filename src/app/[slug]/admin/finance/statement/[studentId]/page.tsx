import { and, eq, inArray } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { classes, guardians, invoices, payments, sections, students } from '@/db/schema';
import { finAdjustments, finConcessions, finInvoiceMeta, finVoids } from '@/db/schema-finance';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { runningBalance, type Movement } from '@/lib/finance-engine';
import { bn, bnDate, isoDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { term } from '@/lib/terms';
import { voidReceipt, waive } from '../../actions';

export const metadata = { title: 'শিক্ষার্থীর হিসাব বিবরণী' };

export default async function Statement({ params, searchParams }: {
  params: Promise<{ slug: string; studentId: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug, studentId } = await params;
  const sp = await searchParams;
  const { inst, role, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const [row] = await db.select({ s: students, cls: classes.name, sec: sections.name, g: guardians })
    .from(students).innerJoin(classes, eq(classes.id, students.classId)).innerJoin(sections, eq(sections.id, students.sectionId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(eq(students.id, studentId), eq(students.institutionId, inst.id)));
  if (!row) notFound();
  const { s, g } = row;
  const [invs, pays, cons] = await Promise.all([
    db.select().from(invoices).where(and(eq(invoices.studentId, s.id), eq(invoices.institutionId, inst.id))),
    db.select().from(payments).where(and(eq(payments.studentId, s.id), eq(payments.institutionId, inst.id))),
    db.select().from(finConcessions).where(eq(finConcessions.studentId, s.id)),
  ]);
  const invIds = invs.map((i) => i.id);
  const [adjs, metas, voids] = await Promise.all([
    invIds.length ? db.select().from(finAdjustments).where(inArray(finAdjustments.invoiceId, invIds)) : Promise.resolve([]),
    invIds.length ? db.select().from(finInvoiceMeta).where(inArray(finInvoiceMeta.invoiceId, invIds)) : Promise.resolve([]),
    pays.length ? db.select().from(finVoids).where(inArray(finVoids.paymentId, pays.map((p) => p.id))) : Promise.resolve([]),
  ]);
  const adjBy = new Map<string, number>();
  adjs.forEach((a) => adjBy.set(a.invoiceId, (adjBy.get(a.invoiceId) ?? 0) + a.amount));
  const voidBy = new Map(voids.map((v) => [v.paymentId, v]));
  const admin = role === 'admin';
  const base = `${instBase(slug)}/admin`;

  // ইনভয়েস = মূল টাকা (মওকুফের আগের), রসিদ ও মওকুফ = জমা
  const moves: (Movement & { voided?: number })[] = [
    ...invs.map((i) => ({ date: i.dueDate, at: i.createdAt.getTime(), amount: i.amount - (adjBy.get(i.id) ?? 0), kind: 'invoice', text: i.label })),
    ...pays.map((p) => {
      const v = voidBy.get(p.id);
      return { date: p.paidOn, at: p.createdAt.getTime(), amount: -p.amount, kind: 'payment', text: v ? `রসিদ বাতিল — ${v.reason}` : `আদায় (${p.method}${p.trxId ? ` · ${p.trxId}` : ''})`, ref: p.receiptNo, href: `${base}/receipts/${p.id}`, voided: v?.originalAmount };
    }),
    ...adjs.map((a) => ({ date: isoDate(a.createdAt), at: a.createdAt.getTime(), amount: a.amount, kind: 'adjust', text: `${a.amount < 0 ? 'মওকুফ' : 'বাড়তি চার্জ'} — ${a.reason}` })),
  ];
  const rows = runningBalance(0, moves);
  const billed = invs.reduce((a, i) => a + i.amount - (adjBy.get(i.id) ?? 0), 0);
  const paid = pays.reduce((a, p) => a + p.amount, 0);
  const waived = adjs.filter((a) => a.amount < 0).reduce((a, x) => a - x.amount, 0);
  const concession = metas.reduce((a, m) => a + m.concession, 0);
  const due = invs.reduce((a, i) => a + i.amount - i.paid, 0);
  const open = invs.filter((i) => i.amount > i.paid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const today = todayBD();
  const activeCons = cons.filter((c) => c.fromDate <= today && (!c.toDate || c.toDate >= today));

  return (
    <main className="page">
      <div className="row noprint">
        <Link className="btn" href={`${base}/students/${s.id}`}>← শিক্ষার্থীর প্রোফাইল (আদায়)</Link>
        <Link className="btn" href={`${base}/finance/dues`}>বকেয়া তালিকা</Link>
        <PrintButton />
      </div>
      {sp.ok && <p className="alert ok noprint">{sp.ok}</p>}
      {sp.e && <p className="alert bad noprint">{sp.e}</p>}
      <div className="paper">
        <div className="ph"><b>{inst.name}</b>{inst.address}<br /><span>শিক্ষার্থীর হিসাব বিবরণী — {bnDate(today)} পর্যন্ত</span></div>
        <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
          <tr><td>নাম: <b>{s.name}</b></td><td className="r">আইডি: <b>{bn(s.code)}</b></td></tr>
          <tr><td>{term(inst.type, inst.site).program}: <b>{row.cls} · {row.sec}</b></td><td className="r">রোল: <b>{bn(s.roll)}</b></td></tr>
          <tr><td>অভিভাবক: <b>{g.name}</b></td><td className="r">মোবাইল: <b>{bn(g.phone)}</b></td></tr>
          {(s.discountPct > 0 || activeCons.length > 0) && <tr><td colSpan={2}>চলতি ছাড়: {[s.discountPct ? `বেতনে ${bn(s.discountPct)}%` : '', ...activeCons.map((c) => `${c.reason} ${c.mode === 'pct' ? `${bn(c.value)}%` : taka(c.value)}`)].filter(Boolean).join(' · ')}</td></tr>}
        </tbody></table>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, marginBottom: 10 }}>
          <span>মোট ধার্য: <b>{taka(billed)}</b></span>
          <span>আদায়: <b>{taka(paid)}</b></span>
          {waived > 0 && <span>মওকুফ: <b>{taka(waived)}</b></span>}
          {concession > 0 && <span>ছাড়/বৃত্তি (ইনভয়েসের আগেই কাটা): <b>{taka(concession)}</b></span>}
          <span>বকেয়া: <b className={due ? 'bad' : 'ok'}>{taka(due)}</b></span>
        </div>

        <table style={{ fontSize: 13 }}>
          <thead><tr><th>তারিখ</th><th>বিবরণ</th><th>রসিদ</th><th className="r">ধার্য</th><th className="r">জমা</th><th className="r">বাকি</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: 'nowrap' }}>{bnDate(r.date)}</td>
                <td>{r.text}{r.voided ? <small className="mute"> (মূল {taka(r.voided)})</small> : null}</td>
                <td className="sm">{r.href ? <Link href={r.href}>{r.ref}</Link> : r.ref}</td>
                <td className="r">{r.amount > 0 ? taka(r.amount) : ''}</td>
                <td className="r">{r.amount < 0 ? taka(-r.amount) : r.kind === 'payment' ? '০' : ''}</td>
                <td className="r"><b>{taka(r.balance)}</b></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="mute">কোনো লেনদেন নেই।</td></tr>}
          </tbody>
        </table>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>হিসাবরক্ষক</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{term(inst.type, inst.site).head}</span>
        </div>
      </div>

      {admin && open.length > 0 && (
        <div className="card noprint">
          <h2>মওকুফ (বকেয়া ইনভয়েস থেকে)</h2>
          <div className="list">
            {open.map((i) => (
              <div key={i.id}>
                <span>{i.label}<br /><small className="mute">শেষ তারিখ {bnDate(i.dueDate)} · বাকি {taka(i.amount - i.paid)}</small></span>
                <form action={waive.bind(null, slug, s.id, i.id)} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <input name="amount" inputMode="numeric" placeholder="৳" required style={{ width: 90 }} defaultValue={i.amount - i.paid} aria-label="মওকুফের টাকা" />
                  <input name="reason" placeholder="কারণ" required minLength={3} style={{ width: 160 }} aria-label="মওকুফের কারণ" />
                  <SubmitButton className="btn s">মওকুফ</SubmitButton>
                </form>
              </div>
            ))}
          </div>
          <p className="sm mute">মওকুফ করলে ইনভয়েসের টাকা কমে, কারণসহ অডিটে থাকে। মাসে মাসে নিয়মিত ছাড় দিতে "ছাড় ও বৃত্তি" ব্যবহার করুন।</p>
        </div>
      )}

      {(canVoid || canEdit) && pays.some((p) => p.amount > 0) && (
        <details className="card noprint">
          <summary><b>রসিদ সংশোধন / বাতিল</b> <span className="sm mute">(ভুল আদায় সংশোধন)</span></summary>
          <div className="list" style={{ marginTop: 10 }}>
            {pays.filter((p) => p.amount > 0).sort((a, b) => b.paidOn.localeCompare(a.paidOn)).map((p) => (
              <div key={p.id}>
                <span>{p.receiptNo} · {bnDate(p.paidOn)}<br /><small className="mute">{p.method} · {taka(p.amount)}</small></span>
                <span className="row" style={{ gap: 6, flexWrap: 'nowrap', flex: 'none' }}>
                  {canEdit && <Link className="btn s" href={`${base}/finance/edit/payment/${p.id}?back=${encodeURIComponent(`${base}/finance/statement/${s.id}`)}`}>সংশোধন</Link>}
                  {canVoid && (
                    <form action={voidReceipt.bind(null, slug, s.id, p.id)} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <input name="reason" placeholder="বাতিলের কারণ" required minLength={3} style={{ width: 200 }} aria-label="বাতিলের কারণ" />
                      <SubmitButton className="btn s d">বাতিল</SubmitButton>
                    </form>
                  )}
                </span>
              </div>
            ))}
          </div>
          <p className="sm mute">বাতিল করলে টাকা আবার বকেয়ায় ফেরে, রসিদটা "বাতিল" দেখায়, নম্বর থেকে যায়। ফেরত দেওয়া টাকা আলাদা ব্যয় ভাউচারে লিখুন। ভুল করে বাতিল হলে <Link href={`${base}/finance/trash`}>বাতিল তালিকা</Link> থেকে ফেরত আনা যায়।</p>
        </details>
      )}
    </main>
  );
}

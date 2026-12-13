import { RichView } from '@/components/RichView';
import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams, hifzLogs, invoices, notices, paymentReports, payments } from '@/db/schema';
import { HifzHistory } from '@/components/HifzHistory';
import { AttendanceCalendar } from '@/components/AttendanceCalendar';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, taka } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { reportPayment } from './actions';

export const metadata = { title: 'অভিভাবক পোর্টাল' };
const STATUS = { pending: 'যাচাই চলছে', accepted: 'গৃহীত', rejected: 'বাতিল' } as const;

export default async function Portal({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, guardian, kids } = await requireGuardian(slug);
  const base = `${instBase(slug)}/portal`;
  if (!kids.length) return <main className="page"><p className="empty">আপনার কোনো সন্তান এখন এই প্রতিষ্ঠানে অধ্যয়নরত নেই।</p></main>;
  const s = kids.find((k) => k.id === sp.c) ?? kids[0];

  const [due, pays, reps, exs, nts, hifz] = await Promise.all([
    db.query.invoices.findMany({ where: and(eq(invoices.studentId, s.id), gt(sql`${invoices.amount} - ${invoices.paid}`, 0)), orderBy: invoices.dueDate }),
    db.query.payments.findMany({ where: eq(payments.studentId, s.id), orderBy: desc(payments.createdAt), limit: 5 }),
    db.query.paymentReports.findMany({ where: eq(paymentReports.studentId, s.id), orderBy: desc(paymentReports.createdAt), limit: 5 }),
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, s.yearId), eq(exams.published, true)), orderBy: desc(exams.createdAt) }),
    db.query.notices.findMany({
      where: and(eq(notices.institutionId, inst.id), ne(notices.audience, 'teacher')),
      orderBy: desc(notices.publishedOn), limit: 8, with: { attachment: true },
    }),
    db.query.hifzLogs.findMany({ where: eq(hifzLogs.studentId, s.id), orderBy: desc(hifzLogs.date), limit: 14 }),
  ]);
  const total = due.reduce((a, i) => a + i.amount - i.paid, 0);
  const pendingTotal = reps.filter((r) => r.status === 'pending').reduce((a, r) => a + r.amount, 0);

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      {sp.ok && <p className="alert ok">পেমেন্টের তথ্য জমা হয়েছে। হিসাবরক্ষক যাচাই করলে রসিদ এখানে দেখতে পাবেন।</p>}
      {sp.e && <p className="alert bad">{sp.e}</p>}
      <div className="card" style={{ background: 'var(--acc)', color: '#fff', border: 0 }}>
        <h1 style={{ fontSize: 26 }}>আসসালামু আলাইকুম, {guardian.name}</h1>
        <p style={{ margin: 0, opacity: 0.9 }}>{bn(kids.length)} সন্তান {inst.name}-এ পড়ে</p>
        {kids.length > 1 && (
          <div className="row" style={{ marginTop: 12 }}>
            {kids.map((k) => (
              <Link key={k.id} href={`${base}?c=${k.id}`} className="btn s"
                style={k.id === s.id ? { background: '#fff', color: 'var(--acc)' } : { background: 'transparent', color: '#fff', borderColor: '#fff' }}>
                {k.name} · {k.class.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <div className="av" style={{ width: 64, height: 64 }}>{s.photo?.url ? <img src={s.photo.url} alt="" /> : s.name[0]}</div>
        <div><h2 style={{ margin: 0 }}>{s.name}</h2><span className="mute">{s.class.name} · শাখা {s.section.name} · রোল {bn(s.roll)} · আইডি {bn(s.code)}</span></div>
      </div>

      <div className="g2">
        <div className="card"><h2>হাজিরা</h2><AttendanceCalendar studentId={s.id} /></div>

        <div className="card">
          <div className="hd"><h2>ফি ও বকেয়া</h2><b className={total ? 'bad' : 'ok'} style={{ fontSize: 22 }}>{total ? taka(total) : 'বকেয়া নেই'}</b></div>
          {due.length > 0 && <div className="list">{due.map((i) => <div key={i.id}><span>{i.label}</span><b>{taka(i.amount - i.paid)}</b></div>)}</div>}
          {total > pendingTotal && (
            <form action={reportPayment.bind(null, slug, s.id)} className="card" style={{ background: 'var(--pale)', border: 0, marginTop: 12 }}>
              <b>মোবাইলে টাকা পাঠিয়েছেন?</b>
              {inst.site.paymentNote ? <RichView className="sm" style={{ margin: '.3em 0 10px' }} value={inst.site.paymentNote} /> : <p className="sm" style={{ margin: '.3em 0 10px' }}>প্রতিষ্ঠানের নম্বরে বিকাশ/নগদে টাকা পাঠিয়ে নিচে TrxID দিন। হিসাবরক্ষক মিলিয়ে নিলে রসিদ পাবেন।</p>}
              <div className="fg">
                <label>মাধ্যম<select name="method"><option>বিকাশ</option><option>নগদ</option><option>রকেট</option></select></label>
                <label>টাকা<input name="amount" type="number" min={1} max={total - pendingTotal} defaultValue={total - pendingTotal} required /></label>
                <label>TrxID<input name="trxId" required minLength={6} maxLength={30} placeholder="যেমন 9KD7XA21BQ" /></label>
                <label>যে নম্বর থেকে পাঠিয়েছেন<input name="payerPhone" inputMode="tel" defaultValue={guardian.phone} /></label>
              </div>
              <div className="actions"><SubmitButton>জমা দিন</SubmitButton></div>
            </form>
          )}
          {reps.length > 0 && (
            <>
              <h3 style={{ marginTop: 14 }}>আপনার পাঠানো পেমেন্ট</h3>
              <div className="list">{reps.map((r) => <div key={r.id}><span>{r.method} · {r.trxId} · {taka(r.amount)}</span><span className="chip">{STATUS[r.status]}</span></div>)}</div>
            </>
          )}
          <h3 style={{ marginTop: 14 }}>রসিদ</h3>
          <div className="list">
            {pays.map((p) => <div key={p.id}><span>{bnDate(p.paidOn)} · {p.method}</span><span><b>{taka(p.amount)}</b> <Link className="sm" href={`${base}/receipts/${p.id}`}>দেখুন</Link></span></div>)}
            {!pays.length && <p className="mute">এখনো কোনো রসিদ নেই।</p>}
          </div>
        </div>
      </div>

      {hifz.length > 0 && <div className="card"><HifzHistory logs={hifz} /></div>}

      <div className="g2">
        <div className="card">
          <h2>পরীক্ষার ফল</h2>
          <div className="list">
            {exs.map((ex) => <div key={ex.id}><span>{ex.name}</span><Link className="btn s" href={`${base}/result/${ex.id}?c=${s.id}`}>রিপোর্ট কার্ড</Link></div>)}
            {!exs.length && <p className="mute">এখনো কোনো ফল প্রকাশিত হয়নি।</p>}
          </div>
        </div>
        <div className="card">
          <h2>নোটিশ</h2>
          <div className="list">
            {nts.map((n) => (
              <div key={n.id} style={{ display: 'block' }}>
                <b>{n.title}</b>
                {n.body && <RichView className="sm" style={{ margin: '.2em 0' }} value={n.body} />}
                <small className="mute">{bnDate(n.publishedOn)}</small>
                {n.attachment && <> · <Link className="sm" href={`${instBase(slug)}/docs/${n.attachment.id}`}>PDF দেখুন</Link></>}
              </div>
            ))}
            {!nts.length && <p className="mute">কোনো নোটিশ নেই।</p>}
          </div>
        </div>
      </div>
    </main>
  );
}


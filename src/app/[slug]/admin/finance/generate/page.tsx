import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, students, users } from '@/db/schema';
import { finAudit, finHeadAmounts, finHeads } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { FREQ_LABEL } from '@/lib/finance';
import { bn, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { addLateFines, generateInvoices } from '../actions';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'ইনভয়েস তৈরি — হিসাব কেন্দ্র' };

export default async function Generate({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ h?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const heads = await db.select().from(finHeads).where(and(eq(finHeads.institutionId, inst.id), eq(finHeads.active, true))).orderBy(asc(finHeads.sortOrder));
  const h = heads.find((x) => x.id === sp.h) ?? heads[0];
  const [allCls, amounts, counts, log] = await Promise.all([
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }),
    h ? db.select().from(finHeadAmounts).where(eq(finHeadAmounts.headId, h.id)) : Promise.resolve([]),
    db.select({ c: students.classId, n: sql<number>`count(*)`.mapWith(Number) }).from(students)
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'))).groupBy(students.classId),
    db.select({ a: finAudit, who: users.name }).from(finAudit).leftJoin(users, eq(users.id, finAudit.userId))
      .where(and(eq(finAudit.institutionId, inst.id), inArray(finAudit.action, ['generate', 'late-fine']))).orderBy(desc(finAudit.createdAt)).limit(15),
  ]);
  const am = new Map(amounts.map((a) => [a.classId, a.amount]));
  const cn = new Map(counts.map((c) => [c.c, c.n]));
  const cls = activeClasses(allCls, getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const withAmt = cls.filter((c) => am.get(c.id));
  const expected = withAmt.reduce((a, c) => a + (am.get(c.id) ?? 0) * (cn.get(c.id) ?? 0), 0);
  const fineHeads = heads.filter((x) => x.lateFine > 0);
  const base = `${instBase(slug)}/admin/finance`;

  return (
    <>
      <PageHead title="ইনভয়েস তৈরি" sub="খাত বেছে একসাথে সব শিক্ষার্থীর ইনভয়েস — ছাড় নিজে থেকে বাদ যায়" />
      <main className="page">
        <FinanceNav base={base} active="/generate" admin={role === 'admin'} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {!heads.length ? (
          <p className="alert">কোনো চালু খাত নেই। {role === 'admin' ? <Link href={`${base}/structure`}>আগে ফি কাঠামো তৈরি করুন →</Link> : 'অ্যাডমিনকে ফি কাঠামো তৈরি করতে বলুন।'}</p>
        ) : (
          <>
            <form className="card row" action={`${base}/generate`}>
              <label className="lb">খাত<select name="h" defaultValue={h!.id}>{heads.map((x) => <option key={x.id} value={x.id}>{x.name} ({FREQ_LABEL[x.frequency]})</option>)}</select></label>
              <button className="btn">দেখুন</button>
            </form>
            <form className="card" action={generateInvoices.bind(null, slug)}>
              <input type="hidden" name="head" value={h!.id} />
              <h2>{h!.name} — {FREQ_LABEL[h!.frequency]}</h2>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label className="lb">{h!.frequency === 'monthly' ? 'কোন মাসের' : h!.frequency === 'yearly' ? 'বছর (যে মাসে শেষ তারিখ)' : 'শেষ তারিখের মাস'}
                  <input name="ym" type="month" defaultValue={todayBD().slice(0, 7)} required />
                </label>
                <span className="sm mute">শেষ তারিখ: মাসের {bn(h!.dueDay)} তারিখ</span>
              </div>
              {withAmt.length ? (
                <div className="list" style={{ margin: '12px 0' }}>
                  {withAmt.map((c) => (
                    <div key={c.id}>
                      <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <input type="checkbox" name="cls" value={c.id} defaultChecked style={{ width: 22, minHeight: 22 }} /> {c.name}
                      </label>
                      <span>{taka(am.get(c.id)!)} × {bn(cn.get(c.id) ?? 0)} জন</span>
                    </div>
                  ))}
                  <div><b>ছাড়ের আগে মোট (আনুমানিক)</b><b>{taka(expected)}</b></div>
                </div>
              ) : <p className="alert">এই খাতে কোনো শ্রেণির টাকা ঠিক করা নেই।</p>}
              <p className="sm mute">
                একই খাতের একই {h!.frequency === 'monthly' ? 'মাসের' : h!.frequency === 'yearly' ? 'বছরের' : ''} ইনভয়েস দুবার হয় না — আবার চাপলে শুধু নতুন ভর্তি হওয়াদের জন্য তৈরি হয়।
                সক্রিয় ছাড়/বৃত্তি নিজে থেকে কাটা হয়; পুরো ছাড় পেলে ইনভয়েস হয় না।
              </p>
              <div className="actions"><SubmitButton pendingText="তৈরি হচ্ছে…">ইনভয়েস তৈরি করুন</SubmitButton></div>
            </form>
          </>
        )}

        <div className="card">
          <h2>বিলম্ব ফি</h2>
          {fineHeads.length ? (
            <>
              <p className="sm">
                {fineHeads.map((x) => `${x.name}: ${taka(x.lateFine)} (শেষ তারিখের ${bn(x.fineGraceDays)} দিন পর)`).join(' · ')}
              </p>
              <p className="sm mute">যেসব ইনভয়েসের শেষ তারিখ পেরিয়েছে আর টাকা বাকি, সেগুলোতে একবার করে বিলম্ব ফি-র আলাদা ইনভয়েস যোগ হয়। দুবার চাপলেও একই ইনভয়েসে দুবার হয় না।</p>
              <form action={addLateFines.bind(null, slug)}><SubmitButton className="btn">এখন বিলম্ব ফি যোগ করুন</SubmitButton></form>
            </>
          ) : <p className="mute sm">কোনো খাতে বিলম্ব ফি ঠিক করা নেই (ফি কাঠামোতে দেওয়া যায়)।</p>}
        </div>

        {log.length > 0 && (
          <div className="card scroll">
            <h2>সাম্প্রতিক</h2>
            <table style={{ fontSize: 14 }}>
              <tbody>
                {log.map(({ a, who }) => {
                  const d = a.detail as { head?: string; period?: string; created?: number; waived?: number };
                  return (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{bn(a.createdAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'short', timeStyle: 'short' }))}</td>
                      <td>{who}</td>
                      <td>{a.action === 'late-fine' ? `বিলম্ব ফি — ${bn(d.created ?? 0)}টি` : `${d.head} (${d.period}) — ${bn(d.created ?? 0)}টি${d.waived ? `, পুরো ছাড় ${bn(d.waived)} জন` : ''}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}

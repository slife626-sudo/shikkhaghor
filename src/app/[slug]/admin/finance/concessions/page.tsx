import { and, desc, eq, gte, isNull, or } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, students } from '@/db/schema';
import { finConcessions, finHeads } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { addConcession, endConcession } from '../actions';

export const metadata = { title: 'ছাড় ও বৃত্তি — হিসাব কেন্দ্র' };
const REASONS = ['এতিম', 'অসচ্ছল', 'সহোদর ছাড়', 'মেধা বৃত্তি', 'শিক্ষক/কর্মচারীর সন্তান', 'প্রতিবন্ধী', 'বিশেষ বিবেচনা'];

export default async function Concessions({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ all?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const [rows, heads] = await Promise.all([
    db.select({ c: finConcessions, name: students.name, code: students.code, roll: students.roll, cls: classes.name, head: finHeads.name })
      .from(finConcessions)
      .innerJoin(students, eq(students.id, finConcessions.studentId))
      .innerJoin(classes, eq(classes.id, students.classId))
      .leftJoin(finHeads, eq(finHeads.id, finConcessions.headId))
      .where(and(eq(finConcessions.institutionId, inst.id), sp.all ? undefined : or(isNull(finConcessions.toDate), gte(finConcessions.toDate, today))))
      .orderBy(desc(finConcessions.createdAt)).limit(500),
    db.select().from(finHeads).where(eq(finHeads.institutionId, inst.id)),
  ]);
  const byReason = new Map<string, number>();
  rows.forEach((r) => byReason.set(r.c.reason, (byReason.get(r.c.reason) ?? 0) + 1));
  const base = `${instBase(slug)}/admin/finance`;
  const admin = role === 'admin';

  return (
    <>
      <PageHead title="ছাড় ও বৃত্তি" sub={`${bn(rows.length)}টি ${sp.all ? '' : 'চালু '}ছাড়`} />
      <main className="page">
        <FinanceNav base={base} active="/concessions" admin={admin} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        {admin && (
          <form className="card" action={addConcession.bind(null, slug)}>
            <h2>নতুন ছাড় / বৃত্তি</h2>
            <div className="fg">
              <label>শিক্ষার্থীর আইডি<input name="code" required placeholder="প্রোফাইলে লেখা আইডি" /></label>
              <label>কোন খাতে<select name="head" defaultValue=""><option value="">সব খাতে</option>{heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
              <label>ধরন<select name="mode" defaultValue="pct"><option value="pct">শতাংশ (%)</option><option value="fixed">নির্দিষ্ট টাকা</option></select></label>
              <label>পরিমাণ<input name="value" inputMode="numeric" required placeholder="যেমন ৫০" /></label>
              <label>কারণ<input name="reason" list="reasons" required /></label>
              <datalist id="reasons">{REASONS.map((r) => <option key={r} value={r} />)}</datalist>
              <label>শুরু<input name="fromDate" type="date" defaultValue={today} /></label>
              <label>শেষ (ফাঁকা = চলবে)<input name="toDate" type="date" /></label>
            </div>
            <p className="sm mute">
              ছাড় শুধু "হিসাব কেন্দ্র" থেকে তৈরি নতুন ইনভয়েসে কাটা হয় (আগের তৈরি ইনভয়েসে নয় — সেখানে দরকার হলে শিক্ষার্থীর হিসাব বিবরণী থেকে মওকুফ করুন)।
              একই খাতে একাধিক % ছাড় যোগ হয় (সর্বোচ্চ ১০০%), তারপর নির্দিষ্ট টাকার ছাড় বাদ যায়। লিল্লাহ শিক্ষার্থীর সাধারণ ছাড় % প্রোফাইল থেকেই আসে।
            </p>
            <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
          </form>
        )}

        <div className="card scroll">
          <div className="hd">
            <h2>{sp.all ? 'সব ছাড় (পুরোনোসহ)' : 'চালু ছাড়'}</h2>
            <Link className="sm" href={`${base}/concessions${sp.all ? '' : '?all=1'}`}>{sp.all ? 'শুধু চালু' : 'পুরোনোসহ দেখুন'}</Link>
          </div>
          {byReason.size > 0 && <p className="sm">{[...byReason].map(([r, n]) => `${r}: ${bn(n)}`).join(' · ')}</p>}
          {rows.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>শিক্ষার্থী</th><th>খাত</th><th className="r">ছাড়</th><th>কারণ</th><th>মেয়াদ</th><th /></tr></thead>
              <tbody>
                {rows.map(({ c, name, code, roll, cls, head }) => {
                  const ended = c.toDate != null && c.toDate < today;
                  return (
                    <tr key={c.id} style={ended ? { opacity: 0.55 } : undefined}>
                      <td><Link href={`${base}/statement/${c.studentId}`}><b>{name}</b></Link><br /><small className="mute">{cls} · রোল {bn(roll)} · আইডি {bn(code)}</small></td>
                      <td>{head ?? 'সব খাতে'}</td>
                      <td className="r"><b>{c.mode === 'pct' ? `${bn(c.value)}%` : taka(c.value)}</b></td>
                      <td>{c.reason}</td>
                      <td className="sm">{bnDate(c.fromDate)} থেকে {c.toDate ? bnDate(c.toDate) : 'চলমান'}</td>
                      <td>{admin && !ended && <form action={endConcession.bind(null, slug, c.id)}><button className="btn s">বন্ধ করুন</button></form>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="empty">কোনো ছাড় নেই।</p>}
        </div>
      </main>
    </>
  );
}

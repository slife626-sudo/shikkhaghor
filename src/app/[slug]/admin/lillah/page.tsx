import { and, asc, desc, eq, gte, like, lte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, donations, ledgerEntries, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { daysOfMonth } from '@/lib/attendance';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { addDonation, addLillahMember, setLillah } from './actions';

export const metadata = { title: 'লিল্লাহ বোর্ডিং' };
const FUND = { lillah: 'লিল্লাহ', zakat: 'যাকাত', sadaqah: 'সদকা', general: 'সাধারণ দান' } as const;

export default async function LillahPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ m?: string; ok?: string; e?: string; r?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, canEdit, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const today = todayBD();
  const ym = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const days = daysOfMonth(ym);
  const base = `${instBase(slug)}/admin/lillah`;

  const [byFund, [spent], monthList, members, others] = await Promise.all([
    db.select({ fund: donations.fund, sum: sql<number>`sum(${donations.amount})`.mapWith(Number) }).from(donations)
      .where(eq(donations.institutionId, inst.id)).groupBy(donations.fund),
    db.select({ sum: sql<number>`coalesce(sum(${ledgerEntries.amount}),0)`.mapWith(Number) }).from(ledgerEntries)
      .where(and(eq(ledgerEntries.institutionId, inst.id), eq(ledgerEntries.type, 'expense'), like(ledgerEntries.category, 'লিল্লাহ%'))),
    db.query.donations.findMany({
      where: and(eq(donations.institutionId, inst.id), gte(donations.receivedOn, days[0]), lte(donations.receivedOn, days.at(-1)!)),
      orderBy: desc(donations.receivedOn),
    }),
    db.select({ id: students.id, name: students.name, roll: students.roll, cls: classes.name, disc: students.discountPct })
      .from(students).innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'), eq(students.isLillah, true))).orderBy(asc(classes.sortOrder), asc(students.roll)),
    db.select({ id: students.id, name: students.name, roll: students.roll, cls: classes.name })
      .from(students).innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'), eq(students.isLillah, false))).orderBy(asc(classes.sortOrder), asc(students.roll)),
  ]);
  const totals = Object.fromEntries(byFund.map((f) => [f.fund, f.sum])) as Record<string, number>;
  const received = byFund.reduce((a, f) => a + f.sum, 0);
  const [y, m] = ym.split('-').map(Number);

  return (
    <>
      <PageHead title="লিল্লাহ বোর্ডিং ও দান" />
      <main className="page">
        {sp.ok === 'donation' && <p className="alert ok">দান গ্রহণ হয়েছে। {sp.r && <Link href={`${base}/receipt/${sp.r}`}>রসিদ দেখুন / প্রিন্ট করুন</Link>}</p>}
        {sp.ok === 'member' && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="tiles">
          <div className="tile hi"><span>তহবিলে মোট জমা</span><b>{taka(received)}</b><span>শুরু থেকে এ পর্যন্ত</span></div>
          <div className="tile"><span>লিল্লাহ বোর্ডিং খরচ</span><b className="bad">{taka(spent.sum)}</b><span>"আয়-ব্যয়" পাতার "লিল্লাহ…" খাত</span></div>
          <div className="tile"><span>অবশিষ্ট</span><b className={received - spent.sum < 0 ? 'bad' : 'ok'}>{taka(received - spent.sum)}</b></div>
          <div className="tile"><span>লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী</span><b>{bn(members.length)} জন</b></div>
        </div>
        <div className="card row" style={{ gap: 18 }}>
          {Object.entries(FUND).map(([k, v]) => <span key={k} style={{ flex: 'none' }}>{v}: <b>{taka(totals[k] ?? 0)}</b></span>)}
        </div>

        <form action={addDonation.bind(null, slug)} className="card">
          <h2>দান গ্রহণ</h2>
          <div className="fg">
            <label>দাতার নাম *<input name="donorName" required placeholder="নাম প্রকাশে অনিচ্ছুক হলে লিখুন: একজন শুভাকাঙ্ক্ষী" /></label>
            <label>দাতার মোবাইল<input name="phone" inputMode="tel" /></label>
            <label>তহবিল<select name="fund">{Object.entries(FUND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>টাকা *<input name="amount" type="number" min={1} required /></label>
            <label>মাধ্যম<select name="method"><option>ক্যাশ</option><option>বিকাশ</option><option>নগদ</option><option>রকেট</option><option>ব্যাংক</option></select></label>
            <label>TrxID / চেক নং<input name="trxId" /></label>
            <label>তারিখ<input name="receivedOn" type="date" max={today} defaultValue={today} /></label>
            <label>নোট<input name="note" placeholder="যেমন: মরহুম পিতার নামে" /></label>
          </div>
          <div className="actions"><SubmitButton>দান গ্রহণ ও রসিদ</SubmitButton></div>
        </form>

        <div className="card">
          <div className="hd">
            <h2>দানের তালিকা — {MONTHS[m - 1]} {bn(y)}</h2>
            <form className="row" action={base} style={{ flex: 'none' }}>
              <input name="m" type="month" defaultValue={ym} max={today.slice(0, 7)} aria-label="মাস" style={{ width: 'auto' }} /><button className="btn s">দেখুন</button>
            </form>
          </div>
          <div className="list">
            {monthList.map((d) => (
              <div key={d.id}>
                <span><b>{d.donorName}</b> <span className="chip">{FUND[d.fund]}</span><br /><small className="mute">{d.receiptNo} · {bnDate(d.receivedOn)} · {d.method}{d.note ? ` · ${d.note}` : ''}</small></span>
                <span><b>{taka(d.amount)}</b> <Link className="sm" href={`${base}/receipt/${d.id}`}>রসিদ</Link>{(canEdit || canVoid) && <> · <Link className="sm" href={`${instBase(slug)}/admin/finance/edit/donation/${d.id}?back=${encodeURIComponent(`${base}?m=${ym}`)}`}>সংশোধন</Link></>}</span>
              </div>
            ))}
            {!monthList.length && <p className="mute">এ মাসে কোনো দান লেখা হয়নি।</p>}
          </div>
          <p className="sm mute">মোট {taka(monthList.reduce((a, d) => a + d.amount, 0))}</p>
        </div>

        <div className="card">
          <h2>লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী</h2>
          <p className="sm mute">এখানে যুক্ত করলে বেতনে ১০০% ছাড় বসে যায় আর হোস্টেল ফি-র ইনভয়েস হয় না। আগের বকেয়া থাকলে সেটা আলাদাভাবে মওকুফ করতে হবে।</p>
          <div className="list">
            {members.map((s) => (
              <div key={s.id}>
                <span><Link href={`${instBase(slug)}/admin/students/${s.id}`}><b>{s.name}</b></Link> <small className="mute">· {s.cls} · রোল {bn(s.roll)}</small></span>
                <form action={setLillah.bind(null, slug, s.id, false)}><button className="btn s d">তালিকা থেকে বাদ</button></form>
              </div>
            ))}
            {!members.length && <p className="mute">কেউ নেই।</p>}
          </div>
          {others.length > 0 && (
            <form action={addLillahMember.bind(null, slug)} className="row" style={{ marginTop: 10 }}>
              <select name="studentId" aria-label="শিক্ষার্থী">{others.map((s) => <option key={s.id} value={s.id}>{s.cls} · রোল {bn(s.roll)} · {s.name}</option>)}</select>
              <SubmitButton className="btn s p">লিল্লাহ বোর্ডিংয়ে যুক্ত করুন</SubmitButton>
            </form>
          )}
        </div>
      </main>
    </>
  );
}

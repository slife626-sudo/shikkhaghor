import { and, eq, lt, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { invoices, paymentLines, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { getCurrentYear } from '@/lib/tenant';
import { clearOldDues, saveCurrentYear, setEntryMode } from './actions';

export const metadata = { title: 'সিস্টেম শুরুর প্রস্তুতি' };

const MSG: Record<string, string> = {
  'entry-on': 'প্রাথমিক ডাটা এন্ট্রি মোড চালু — এখন শিক্ষার্থী যোগ করলে কোনো ইনভয়েস বসবে না।',
  'entry-off': 'প্রাথমিক ডাটা এন্ট্রি মোড বন্ধ — এখন থেকে নতুন ভর্তিতে ভর্তি ফি ও চলতি মাসের বেতন নিজে থেকে বসবে।',
  year: 'চলতি শিক্ষাবর্ষ সেভ হয়েছে।',
};

export default async function StartPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; n?: string; before?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const p = await permsFor(slug, ['admin']);
  const inst = p.inst;
  const on = p.cfg.entryMode;
  const year = await getCurrentYear(inst.id);
  // ডিফল্ট: চলতি শিক্ষাবর্ষ শেষের পরের দিন (যেমন ১ জানুয়ারি ২০২৭)
  const nextJan = `${Number((year?.endDate ?? new Date().toISOString()).slice(0, 4)) + 1}-01-01`;
  const before = /^\d{4}-\d{2}-\d{2}$/.test(sp.before ?? '') ? sp.before! : nextJan;
  const [[st], [due]] = await Promise.all([
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(students).where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'))),
    db.select({ n: sql<number>`count(*)`.mapWith(Number), sum: sql<number>`coalesce(sum(${invoices.amount}), 0)`.mapWith(Number), kids: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number) })
      .from(invoices).where(and(
        eq(invoices.institutionId, inst.id), eq(invoices.paid, 0), lt(invoices.dueDate, before),
        sql`not exists (select 1 from ${paymentLines} where ${paymentLines.invoiceId} = ${invoices.id})`,
      )),
  ]);
  const here = `${instBase(slug)}/admin/students/start`;

  return (
    <>
      <PageHead title="সিস্টেম শুরুর প্রস্তুতি" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')} · ${bn(st.n)} জন সক্রিয় শিক্ষার্থী`}>
        <Link className="btn" href={`${instBase(slug)}/admin/students/new`}>শিক্ষার্থী যোগ করুন</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {sp.ok === 'cleared' && <p className="alert ok">{bn(Number(sp.n ?? 0))}টি বকেয়া ইনভয়েস মুছে ফেলা হয়েছে।</p>}
        {sp.ok && MSG[sp.ok] && <p className="alert ok">{MSG[sp.ok]}</p>}
        <p className="sm mute">ম্যানুয়াল পদ্ধতি থেকে সিস্টেমে আসার সময় পুরোনো শিক্ষার্থীদের তথ্য তুলতে এই পাতা। কাজ শেষে এন্ট্রি মোড বন্ধ করবেন।</p>

        <div className="card">
          <div className="hd"><h2>১. প্রাথমিক ডাটা এন্ট্রি মোড</h2><b className={on ? 'ok' : 'mute'}>{on ? 'চালু' : 'বন্ধ'}</b></div>
          <p>চালু থাকলে শিক্ষার্থী যোগ করলে (হাতে বা অনলাইন আবেদন থেকে) <b>ভর্তি ফি আর চলতি মাসের বেতনের ইনভয়েস বসবে না</b>। শুধু তথ্য জমা হবে।</p>
          <form action={setEntryMode.bind(null, slug, !on)}>
            <SubmitButton className={on ? 'btn' : 'btn p'}>{on ? 'বন্ধ করুন (ডাটা এন্ট্রি শেষ)' : 'চালু করুন'}</SubmitButton>
          </form>
          <p className="sm mute">বন্ধ করার পর নতুন ভর্তিতে আবার আগের মতো ইনভয়েস বসবে। জানুয়ারির বেতন বসাবেন হিসাব কেন্দ্র → "ইনভয়েস তৈরি" থেকে, সবার জন্য একসাথে।</p>
        </div>

        <div className="card">
          <h2>২. চলতি শিক্ষাবর্ষ</h2>
          <p className="sm">শিক্ষার্থীদের <b>জানুয়ারি থেকে যে শ্রেণিতে পড়বে</b> সেই শ্রেণিতে তুলছেন? তাহলে এখানে শিক্ষাবর্ষটা ২০২৭ করে দিন (১ জানুয়ারি – ৩১ ডিসেম্বর ২০২৭)।
            আর এখনকার (২০২৬-এর) শ্রেণিতে তুলে জানুয়ারিতে "বর্ষ সমাপনী" দিয়ে উন্নীত করতে চাইলে যেমন আছে রেখে দিন।</p>
          {year && (p.owner ? (
            <form action={saveCurrentYear.bind(null, slug)} className="fg">
              <label>নাম<input name="name" required defaultValue={year.name} /></label>
              <label>শুরু<input name="start" type="date" required defaultValue={year.startDate} /></label>
              <label>শেষ<input name="end" type="date" required defaultValue={year.endDate} /></label>
              <div style={{ alignSelf: 'end' }}><SubmitButton>সেভ করুন</SubmitButton></div>
            </form>
          ) : <p>{bn(year.name)} · {bnDate(year.startDate)} – {bnDate(year.endDate)}</p>)}
          <p className="sm mute">নাম বদলালে যাঁরা আগেই যোগ হয়েছেন তাঁরাও এই শিক্ষাবর্ষেই থাকবেন। তাঁদের আইডি বদলাবে না।</p>
        </div>

        <div className="card">
          <h2>৩. এন্ট্রির সময় বসে যাওয়া বকেয়া মুছুন</h2>
          <form className="row" action={here}>
            <label className="lb">এই তারিখের আগের<input name="before" type="date" defaultValue={before} /></label>
            <button className="btn">হিসাব দেখুন</button>
          </form>
          <p><b>{bnDate(before)}</b>-এর আগের, এক টাকাও জমা হয়নি এমন ইনভয়েস: <b>{bn(due.n)}টি</b> ({bn(due.kids)} জন শিক্ষার্থী, মোট {taka(due.sum)})।</p>
          {due.n > 0 && (p.owner ? (
            <form action={clearOldDues.bind(null, slug)} className="row">
              <input type="hidden" name="before" value={before} />
              <label className="sm"><input type="checkbox" name="confirm" /> আমি নিশ্চিত — এগুলো মুছে দাও</label>
              <SubmitButton className="btn s">{bn(due.n)}টি মুছুন</SubmitButton>
            </form>
          ) : <p className="alert">শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান মুছতে পারেন।</p>)}
          <p className="sm mute">যেসব ইনভয়েসে আংশিক বা পুরো টাকা জমা হয়েছে, বা রসিদ আছে, সেগুলো মোছে না। মুছলে আর ফেরত আনা যায় না, তবে দরকার হলে "ইনভয়েস তৈরি" থেকে আবার বসানো যায়।</p>
        </div>
      </main>
    </>
  );
}

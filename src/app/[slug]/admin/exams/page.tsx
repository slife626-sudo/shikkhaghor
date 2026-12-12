import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { examProgress } from '@/lib/results';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { createExam, deleteExam, togglePublish } from './actions';

export const metadata = { title: 'পরীক্ষা ও ফলাফল' };

export default async function ExamsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const year = await getCurrentYear(inst.id);
  const list = year ? await db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)), orderBy: desc(exams.createdAt) }) : [];
  const prog = await Promise.all(list.map((e) => examProgress(inst.id, e.id)));
  const base = `${instBase(slug)}/admin/exams`;

  return (
    <>
      <PageHead title="পরীক্ষা ও ফলাফল" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')}`} />
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok === 'pub' ? 'ফলাফল প্রকাশিত — অভিভাবক পোর্টাল ও ওয়েবসাইটে দেখা যাবে।' : sp.ok === 'unpub' ? 'প্রকাশ বাতিল হয়েছে।' : 'সেভ হয়েছে।'}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {role === 'admin' && (
          <form action={createExam.bind(null, slug)} className="card row">
            <label className="lb">নতুন পরীক্ষার নাম<input name="name" required placeholder="যেমন প্রথম সাময়িক পরীক্ষা" /></label>
            <label className="lb">শুরুর তারিখ<input name="startDate" type="date" defaultValue={todayBD()} /></label>
            <SubmitButton>তৈরি করুন</SubmitButton>
          </form>
        )}
        <div className="g2">
          {list.map((ex, i) => (
            <div key={ex.id} className="card">
              <div className="hd">
                <h2>{ex.name}</h2>
                <span className="chip">{ex.published ? 'ফলাফল প্রকাশিত' : 'খসড়া'}</span>
              </div>
              <p className="sm mute" style={{ marginTop: 0 }}>শুরু {bnDate(ex.startDate)}</p>
              <div className="sm">নম্বর এন্ট্রি {bn(prog[i])}%</div>
              <div className="progress" style={{ margin: '6px 0 14px' }}><i style={{ width: `${prog[i]}%` }} /></div>
              <div className="row">
                {!ex.published && <Link className="btn p s" href={`${base}/${ex.id}/marks`}>নম্বর দিন</Link>}
                <Link className="btn s" href={`${base}/${ex.id}/results`}>ফলাফল ও টেবুলেশন</Link>
                <Link className="btn s" href={`${base}/${ex.id}/admit`}>অ্যাডমিট কার্ড</Link>
              </div>
              {role === 'admin' && (
                <div className="row" style={{ marginTop: 10 }}>
                  <form action={togglePublish.bind(null, slug, ex.id)}>
                    <button className={'btn s ' + (ex.published ? '' : 'p')}>{ex.published ? 'প্রকাশ বাতিল' : 'ফলাফল প্রকাশ করুন'}</button>
                  </form>
                  {prog[i] === 0 && <form action={deleteExam.bind(null, slug, ex.id)}><button className="btn s d">মুছুন</button></form>}
                </div>
              )}
              {!ex.published && prog[i] < 100 && role === 'admin' && <p className="sm mute">সব নম্বর এন্ট্রি না হলেও প্রকাশ করা যায় — তখন যাদের নম্বর অসম্পূর্ণ, তাদের ফল "অসম্পূর্ণ" দেখাবে।</p>}
            </div>
          ))}
        </div>
        {!list.length && <p className="empty">এ শিক্ষাবর্ষে এখনো কোনো পরীক্ষা নেই।{role === 'admin' ? ' ওপরের ফর্ম দিয়ে তৈরি করুন।' : ''}</p>}
      </main>
    </>
  );
}

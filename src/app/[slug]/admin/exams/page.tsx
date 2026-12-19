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
import { AutoSubmitSelect } from '@/components/AutoSubmitSelect';
import { getConfig } from '@/lib/config';
import { createExam, deleteExam, setExamType, togglePublish } from './actions';

export const metadata = { title: 'পরীক্ষা ও ফলাফল' };

export default async function ExamsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; t?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'teacher']);
  const year = await getCurrentYear(inst.id);
  const all = year ? await db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), eq(exams.yearId, year.id)), orderBy: desc(exams.createdAt) }) : [];
  const cfg = getConfig(inst.site, inst.type);
  const typeOf = (id: string) => cfg.examTypes.find((t) => t.key === inst.site.examTypeOf?.[id]);
  const active = cfg.examTypes.filter((t) => t.on);
  const filter = sp.t && cfg.examTypes.some((t) => t.key === sp.t) ? sp.t : sp.t === 'none' ? 'none' : '';
  const list = all.filter((e) => !filter || (filter === 'none' ? !typeOf(e.id) : inst.site.examTypeOf?.[e.id] === filter));
  const countOf = (k: string) => all.filter((e) => inst.site.examTypeOf?.[e.id] === k).length;
  const untyped = all.filter((e) => !typeOf(e.id)).length;
  const prog = await Promise.all(list.map((e) => examProgress(inst.id, e.id)));
  const base = `${instBase(slug)}/admin/exams`;

  return (
    <>
      <PageHead title="পরীক্ষা ও ফলাফল" sub={`শিক্ষাবর্ষ ${bn(year?.name ?? '—')}`} />
      <main className="page">
        {sp.ok && <p className="alert ok">{sp.ok === 'pub' ? 'ফলাফল প্রকাশিত — অভিভাবক পোর্টাল ও ওয়েবসাইটে দেখা যাবে।' : sp.ok === 'unpub' ? 'প্রকাশ বাতিল হয়েছে।' : sp.ok === 'saved_rc' ? 'পরীক্ষা তৈরি হয়েছে, ফলাফল কেন্দ্রও চালু হয়েছে (কনফিগারেশনের ডিফল্ট নিয়মে)।' : 'সেভ হয়েছে।'}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {role === 'admin' && (
          <form action={createExam.bind(null, slug)} className="card row">
            <label className="lb">পরীক্ষার ধরন
              <select name="type" defaultValue={active[0]?.key ?? ''}>
                {active.map((t) => <option key={t.key} value={t.key}>{t.name}{t.repeat ? ` (${bn(countOf(t.key) + 1)} নম্বর)` : ''}</option>)}
                <option value="">ধরন ছাড়া (শুধু নাম)</option>
              </select>
            </label>
            <label className="lb">নাম (ঐচ্ছিক)<input name="name" placeholder="ফাঁকা রাখলে ধরনের নাম বসবে" /></label>
            <label className="lb">শুরুর তারিখ<input name="startDate" type="date" defaultValue={todayBD()} /></label>
            <SubmitButton>তৈরি করুন</SubmitButton>
          </form>
        )}
        {all.length > 0 && (
          <div className="row" style={{ alignItems: 'center' }}>
            <Link className={'btn s' + (!filter ? ' p' : '')} href={base} style={{ flex: 'none' }}>সব ({bn(all.length)})</Link>
            {cfg.examTypes.filter((t) => countOf(t.key) > 0).map((t) => (
              <Link key={t.key} className={'btn s' + (filter === t.key ? ' p' : '')} href={`${base}?t=${t.key}`} style={{ flex: 'none' }}>{t.name} ({bn(countOf(t.key))})</Link>
            ))}
            {untyped > 0 && <Link className={'btn s' + (filter === 'none' ? ' p' : '')} href={`${base}?t=none`} style={{ flex: 'none' }}>ধরন নেই ({bn(untyped)})</Link>}
            {role === 'admin' && <Link className="btn s" href={`${instBase(slug)}/admin/settings/config#examTypes`} style={{ flex: 'none', marginLeft: 'auto' }}>⚙ পরীক্ষার ধরন</Link>}
          </div>
        )}
        <div className="g2">
          {list.map((ex, i) => (
            <div key={ex.id} className="card">
              <div className="hd">
                <h2>{ex.name}</h2>
                <span className="chip">{ex.published ? 'ফলাফল প্রকাশিত' : 'খসড়া'}</span>
              </div>
              {role === 'admin' ? (
                <form action={setExamType.bind(null, slug, ex.id)} style={{ marginBottom: 8 }}>
                  <AutoSubmitSelect name="type" defaultValue={inst.site.examTypeOf?.[ex.id] ?? ''} aria-label="পরীক্ষার ধরন" style={{ minHeight: 34, padding: '4px 10px', fontSize: 14, width: 'auto' }}>
                    {!typeOf(ex.id) && <option value="">ধরন বাছাই করুন…</option>}
                    {cfg.examTypes.filter((t) => t.on || t.key === inst.site.examTypeOf?.[ex.id]).map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                  </AutoSubmitSelect>
                </form>
              ) : typeOf(ex.id) && <p className="sm" style={{ margin: '0 0 6px' }}><span className="chip">{typeOf(ex.id)!.name}</span></p>}
              <p className="sm mute" style={{ marginTop: 0 }}>শুরু {bnDate(ex.startDate)}</p>
              <div className="sm">নম্বর এন্ট্রি {bn(prog[i])}%</div>
              <div className="progress" style={{ margin: '6px 0 14px' }}><i style={{ width: `${prog[i]}%` }} /></div>
              <div className="row">
                {!ex.published && <Link className="btn p s" href={`${base}/${ex.id}/marks`}>নম্বর দিন</Link>}
                <Link className="btn s" href={`${base}/${ex.id}/results`}>ফলাফল ও টেবুলেশন</Link>
                <Link className="btn s" href={`${base}/${ex.id}/admit`}>অ্যাডমিট কার্ড</Link>
                <Link className="btn s" href={`${base}/${ex.id}/schedule`}>রুটিন</Link>
                <Link className="btn s" href={`${base}/${ex.id}/seats`}>আসন</Link>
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
        {!list.length && filter && <p className="empty">এই ধরনের কোনো পরীক্ষা নেই।</p>}
        {!all.length && <p className="empty">এ শিক্ষাবর্ষে এখনো কোনো পরীক্ষা নেই।{role === 'admin' ? ' ওপরের ফর্ম দিয়ে তৈরি করুন।' : ''}</p>}
      </main>
    </>
  );
}

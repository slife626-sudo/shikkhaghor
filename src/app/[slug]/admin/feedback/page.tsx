import { and, desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, guardians, students } from '@/db/schema';
import { feedback } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { FEEDBACK_TABLES, missingTables } from '@/lib/db-ready';
import { catLabel, FEEDBACK_CATS, FEEDBACK_STATUS, isFeedbackStatus } from '@/lib/feedback';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { answerFeedback, markAllSeen, savePublicForm } from './actions';

export const metadata = { title: 'মতামত ও অভিযোগ' };

export default async function FeedbackAdmin({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; c?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const missing = await missingTables(FEEDBACK_TABLES);
  if (missing.length) return <SetupNeeded title="মতামত ও অভিযোগ" file="neon-update-12.sql" missing={missing} />;
  const cfg = getConfig(inst.site, inst.type);
  const base = `${instBase(slug)}/admin/feedback`;
  const st = isFeedbackStatus(sp.s) ? sp.s : sp.s === 'all' ? 'all' : 'open';
  const cat = FEEDBACK_CATS.some((c) => c.key === sp.c) ? sp.c! : '';
  const here = `${base}?s=${st}${cat ? `&c=${cat}` : ''}`;

  const where = and(
    eq(feedback.institutionId, inst.id),
    st === 'open' ? sql`${feedback.status} <> 'resolved'` : st === 'all' ? undefined : eq(feedback.status, st),
    cat ? eq(feedback.category, cat) : undefined,
  );
  const [rows, counts] = await Promise.all([
    db.select({ f: feedback, g: guardians.name, gphone: guardians.phone, kid: students.name, kcode: students.code, cls: classes.name })
      .from(feedback)
      .leftJoin(guardians, eq(guardians.id, feedback.guardianId))
      .leftJoin(students, eq(students.id, feedback.studentId))
      .leftJoin(classes, eq(classes.id, students.classId))
      .where(where).orderBy(desc(feedback.createdAt)).limit(200),
    db.select({ s: feedback.status, n: sql<number>`count(*)`.mapWith(Number) }).from(feedback).where(eq(feedback.institutionId, inst.id)).groupBy(feedback.status),
  ]);
  const cnt = (k: string) => counts.find((c) => c.s === k)?.n ?? 0;
  const tabs: [string, string][] = [['open', `খোলা (${bn(cnt('new') + cnt('seen'))})`], ['new', `নতুন (${bn(cnt('new'))})`], ['resolved', `সমাধান (${bn(cnt('resolved'))})`], ['all', 'সব']];

  return (
    <>
      <PageHead title="মতামত ও অভিযোগ" sub={cnt('new') ? `${bn(cnt('new'))}টি নতুন` : undefined}>
        {cnt('new') > 0 && <form action={markAllSeen.bind(null, slug)}><button className="btn">সব নতুনকে "দেখা হয়েছে"</button></form>}
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card row noprint" style={{ gap: 6, flexWrap: 'wrap' }}>
          {tabs.map(([k, l]) => <Link key={k} className={'btn s' + (st === k ? ' p' : '')} href={`${base}?s=${k}${cat ? `&c=${cat}` : ''}`}>{l}</Link>)}
          <form action={base} className="row" style={{ marginLeft: 'auto', gap: 6 }}>
            <input type="hidden" name="s" value={st} />
            <select name="c" defaultValue={cat} aria-label="বিষয়"><option value="">সব বিষয়</option>{FEEDBACK_CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
            <button className="btn s">দেখুন</button>
          </form>
        </div>

        {rows.map(({ f, g, gphone, kid, kcode, cls }) => {
          const who = f.source === 'web'
            ? <>ওয়েবসাইট থেকে · <b>{f.name}</b> · <a href={`tel:${f.phone}`}>{bn(f.phone ?? '')}</a></>
            : f.anonymous ? <>অভিভাবক (নাম গোপন){cls ? ` · ${cls}` : ''}</>
              : <>অভিভাবক · <b>{g ?? '—'}</b>{gphone ? <> · <a href={`tel:${gphone}`}>{bn(gphone)}</a></> : null}{kid ? <> · <Link href={`${instBase(slug)}/admin/students/${f.studentId}`}>{kid}</Link> ({cls}, {bn(kcode ?? '')})</> : null}</>;
          return (
            <div key={f.id} id={`f-${f.id}`} className="card">
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <b>{catLabel(f.category)}</b>
                <span className="sm"><span className={FEEDBACK_STATUS[f.status].cls}>{FEEDBACK_STATUS[f.status].label}</span> · {bnDate(f.createdAt.toISOString().slice(0, 10))}</span>
              </div>
              <div className="sm mute" style={{ margin: '2px 0 8px' }}>{who}</div>
              <p style={{ whiteSpace: 'pre-line', margin: 0 }}>{f.message}</p>
              <form action={answerFeedback.bind(null, slug, f.id, here)} style={{ marginTop: 10 }}>
                {f.source === 'portal' && (
                  <label className="lb">উত্তর (অভিভাবক পোর্টালে দেখবেন)
                    <textarea name="reply" rows={2} defaultValue={f.reply ?? ''} maxLength={2000} />
                  </label>
                )}
                {f.source === 'web' && <p className="sm mute" style={{ margin: '0 0 6px' }}>ওয়েবসাইটের বার্তার উত্তর এখানে দেখানো যায় না — দেওয়া নম্বরে ফোন বা SMS করুন।</p>}
                <div className="row" style={{ gap: 8, marginTop: 6 }}>
                  <select name="status" defaultValue={f.status === 'new' ? (f.source === 'portal' ? 'resolved' : 'seen') : f.status} aria-label="অবস্থা">
                    {(['new', 'seen', 'resolved'] as const).map((k) => <option key={k} value={k}>{FEEDBACK_STATUS[k].label}</option>)}
                  </select>
                  <SubmitButton>সেভ</SubmitButton>
                  {f.repliedAt && <span className="sm mute">উত্তর দেওয়া হয়েছে {bnDate(f.repliedAt.toISOString().slice(0, 10))}</span>}
                </div>
              </form>
            </div>
          );
        })}
        {!rows.length && <p className="empty">এখানে কোনো বার্তা নেই।</p>}

        <details className="card noprint">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>সেটিং</summary>
          <form action={savePublicForm.bind(null, slug)} style={{ marginTop: 10 }}>
            <label className="sm"><input type="checkbox" name="publicForm" defaultChecked={cfg.feedback.publicForm} /> ওয়েবসাইটের যোগাযোগ পাতায় "আমাদের লিখুন" ফর্ম দেখাও (লগইন ছাড়া যে কেউ নাম ও মোবাইল দিয়ে লিখতে পারবেন)</label>
            <div style={{ marginTop: 8 }}><SubmitButton>সেভ</SubmitButton></div>
          </form>
          <p className="sm mute">পুরো সুবিধা বন্ধ করতে: সেটিংস → কনফিগারেশন → মডিউল → "মতামত ও অভিযোগ"।</p>
        </details>
      </main>
    </>
  );
}

import { RichView } from '@/components/RichView';
import { and, desc, eq, gt, gte, inArray, ne, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { attendance, exams, hifzLogs, invoices, notices, paymentReports, payments, subjects } from '@/db/schema';
import { studentYears } from '@/db/schema-years';
import { classRoutine } from '@/db/schema-extra';
import { DAY_NAMES, getConfig, pathEnabled } from '@/lib/config';
import { bnTime } from '@/lib/routine';
import { orEmpty } from '@/lib/db-ready';
import { HifzHistory } from '@/components/HifzHistory';
import { AttendanceCalendar } from '@/components/AttendanceCalendar';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { requireGuardian } from '@/lib/guardian';
import { instBase } from '@/lib/paths';
import { gatewayCreds } from '@/lib/gateway';
import { reportPayment, startOnlinePay } from './actions';

export const metadata = { title: 'অভিভাবক পোর্টাল' };
const STATUS = { pending: 'যাচাই চলছে', accepted: 'গৃহীত', rejected: 'বাতিল' } as const;

export default async function Portal({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ gw?: string; c?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, guardian, kids } = await requireGuardian(slug);
  const base = `${instBase(slug)}/portal`;
  if (!kids.length) return <main className="page"><p className="empty">আপনার কোনো সন্তান এখন এই প্রতিষ্ঠানে অধ্যয়নরত নেই।</p></main>;
  const s = kids.find((k) => k.id === sp.c) ?? kids[0];

  const pcfg = getConfig(inst.site, inst.type);
  const mob = pcfg.mobile.portalTabs;
  // ক্লাস রুটিন (মডিউল চালু থাকলে; টেবিল না থাকলে খালি)
  const rt = pathEnabled(pcfg, '/routine')
    ? await orEmpty(db.select({ day: classRoutine.day, period: classRoutine.period, sub: subjects.name }).from(classRoutine)
      .leftJoin(subjects, eq(subjects.id, classRoutine.subjectId)).where(eq(classRoutine.sectionId, s.sectionId)))
    : [];
  const rtCell = new Map(rt.map((x) => [`${x.day}_${x.period}`, x.sub ?? '']));
  const online = Boolean(gatewayCreds(inst)) && pathEnabled(pcfg, '/online-pay');
  const month0 = todayBD().slice(0, 8) + '01';
  // উন্নীত হওয়ার পর আগের বছরের পরীক্ষার ফলও দেখায়
  const years = [...new Set([s.yearId, ...(await orEmpty(db.select({ y: studentYears.yearId }).from(studentYears).where(eq(studentYears.studentId, s.id)))).map((x) => x.y)])];
  const [due, pays, reps, exs, nts, hifz, [am]] = await Promise.all([
    db.query.invoices.findMany({ where: and(eq(invoices.studentId, s.id), gt(sql`${invoices.amount} - ${invoices.paid}`, 0)), orderBy: invoices.dueDate }),
    db.query.payments.findMany({ where: eq(payments.studentId, s.id), orderBy: desc(payments.createdAt), limit: 5 }),
    db.query.paymentReports.findMany({ where: eq(paymentReports.studentId, s.id), orderBy: desc(paymentReports.createdAt), limit: 5 }),
    db.query.exams.findMany({ where: and(eq(exams.institutionId, inst.id), inArray(exams.yearId, years), eq(exams.published, true)), orderBy: desc(exams.createdAt) }),
    db.query.notices.findMany({
      where: and(eq(notices.institutionId, inst.id), ne(notices.audience, 'teacher')),
      orderBy: desc(notices.publishedOn), limit: 8, with: { attachment: true },
    }),
    db.query.hifzLogs.findMany({ where: eq(hifzLogs.studentId, s.id), orderBy: desc(hifzLogs.date), limit: 14 }),
    mob ? db.select({ n: sql<number>`count(*)`.mapWith(Number), a: sql<number>`count(*) filter (where ${attendance.status} = 'A')`.mapWith(Number) })
      .from(attendance).where(and(eq(attendance.studentId, s.id), gte(attendance.date, month0))) : Promise.resolve([{ n: 0, a: 0 }]),
  ]);
  const total = due.reduce((a, i) => a + i.amount - i.paid, 0);
  const pendingTotal = reps.filter((r) => r.status === 'pending').reduce((a, r) => a + r.amount, 0);
  const D = mob ? 'ma-d' : '';
  const dueText = due.length ? due.slice(0, 2).map((i) => i.label).join(', ') + (due.length > 2 ? ` ও আরও ${bn(due.length - 2)}টি` : '') : 'কোনো বকেয়া নেই';

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      {sp.ok && <p className="alert ok">পেমেন্টের তথ্য জমা হয়েছে। হিসাবরক্ষক যাচাই করলে রসিদ এখানে দেখতে পাবেন।</p>}
      {sp.e && <p className="alert bad">{sp.e}</p>}
      {mob && (
        <div className="ma-m mp-home">
          <div className="mp-head">
            <div><span>আসসালামু আলাইকুম, {guardian.name}</span><h1>অভিভাবক পোর্টাল</h1></div>
            <span className="lg">{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name.trim()[0]}</span>
          </div>
          <nav className="mp-kids" aria-label="সন্তান বাছাই">
            {kids.map((k) => (
              <Link key={k.id} href={`${base}?c=${k.id}`} className={k.id === s.id ? 'on' : undefined} aria-current={k.id === s.id ? 'page' : undefined}>
                <span>{k.photo?.url ? <img src={k.photo.url} alt="" /> : k.name.trim()[0]}</span>
                <span><b>{k.name}</b><small>{k.class.name} · রোল {bn(k.roll)}</small></span>
              </Link>
            ))}
          </nav>
          <div className="mp-due">
            <div className="tp">
              <div><span>মোট বকেয়া</span><b>{taka(total)}</b></div>
              <span className="tag">{total ? `${bn(due.length)}টি বিল` : 'বকেয়া নেই'}</span>
            </div>
            <span className="dt">{dueText}{pendingTotal > 0 ? ` · ${taka(pendingTotal)} যাচাই চলছে` : ''}</span>
            <div className="bt">
              {total > pendingTotal ? <a href="#pay">বিকাশ / নগদে পরিশোধ</a> : <a href="#fees">বিস্তারিত</a>}
              <a href="#receipts">রসিদ</a>
            </div>
          </div>
          <div className="mp-two">
            <a href="#attendance">
              <span>এ মাসের হাজিরা</span>
              <b>{am.n ? bn(Math.round(((am.n - am.a) * 100) / am.n)) + '%' : '—'}</b>
              <small>{am.n ? `${bn(am.n)} দিনের ${bn(am.a)} দিন অনুপস্থিত` : 'এ মাসে এখনো হাজিরা নেই'}</small>
            </a>
            {exs[0] ? (
              <Link className="lk" href={`${base}/result/${exs[0].id}?c=${s.id}`}>
                <span>সর্বশেষ ফলাফল</span><b>{exs[0].name}</b><small>রিপোর্ট কার্ড দেখুন</small>
              </Link>
            ) : (
              <a href="#results"><span>সর্বশেষ ফলাফল</span><b>—</b><small>এখনো প্রকাশিত হয়নি</small></a>
            )}
          </div>
          {nts.length > 0 && (
            <div className="mp-sec">
              <h2>নোটিশ</h2>
              <div className="mh-list">
                {nts.slice(0, 3).map((n) => (
                  <a key={n.id} href="#notices"><span className="tx"><b>{n.title}</b><span>{bnDate(n.publishedOn)}</span></span></a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <div className={'card ' + D} style={{ background: 'var(--acc)', color: '#fff', border: 0 }}>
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

      <div className={'card ' + D} style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <div className="av" style={{ width: 64, height: 64 }}>{s.photo?.url ? <img src={s.photo.url} alt="" /> : s.name[0]}</div>
        <div><h2 style={{ margin: 0 }}>{s.name}</h2><span className="mute">{s.class.name} · শাখা {s.section.name} · রোল {bn(s.roll)} · আইডি {bn(s.code)}</span></div>
      </div>

      {/* দ্রুত যান — সবচেয়ে দরকারি কাজগুলো এক চোখে */}
      <nav className="pq" aria-label="দ্রুত যান">
        <a href="#fees"><b>{total ? taka(total) : '✓'}</b><span>{total ? 'ফি দিন' : 'বকেয়া নেই'}</span></a>
        <a href="#results"><b>📊</b><span>ফলাফল</span></a>
        <a href="#attendance"><b>🗓</b><span>হাজিরা</span></a>
        {rt.length > 0 && <a href="#routine"><b>⏰</b><span>ক্লাস রুটিন</span></a>}
        <a href="#receipts"><b>🧾</b><span>রসিদ</span></a>
        {pathEnabled(pcfg, '/feedback') && <Link href={`${base}/feedback`} className="pq-fb"><b>💬</b><span>মতামত / অভিযোগ</span></Link>}
      </nav>

      {rt.length > 0 && (
        <div className="card" id="routine">
          <h2>ক্লাস রুটিন</h2>
          <div className="scroll"><table className="tbl sm">
            <thead><tr><th>বার</th>{pcfg.routine.periods.map((p, i) => <th key={i}>{p.label}<div className="mute">{bnTime(p.start)}</div></th>)}</tr></thead>
            <tbody>{pcfg.routine.days.map((d) => (
              <tr key={d}><td><b>{DAY_NAMES[d]}</b></td>{pcfg.routine.periods.map((_, i) => <td key={i}>{rtCell.get(`${d}_${i + 1}`) ?? ''}</td>)}</tr>
            ))}</tbody>
          </table></div>
        </div>
      )}

      <div className="g2">
        <div className="card" id="attendance"><h2>হাজিরা</h2><AttendanceCalendar studentId={s.id} /></div>

        <div className="card" id="fees">
          <div className="hd"><h2>ফি ও বকেয়া</h2><b className={total ? 'bad' : 'ok'} style={{ fontSize: 22 }}>{total ? taka(total) : 'বকেয়া নেই'}</b></div>
          {sp.gw === 'ok' && <p className="alert ok">অনলাইনে পরিশোধ সফল হয়েছে — রসিদ নিচে দেখুন।</p>}
          {sp.gw === 'check' && <p className="alert">পেমেন্ট এখনো নিশ্চিত হয়নি। কয়েক মিনিট পর পাতাটি আবার খুলুন; টাকা কেটে থাকলে প্রতিষ্ঠানের হিসাবরক্ষক মিলিয়ে দেবেন।</p>}
          {sp.gw === 'fail' && <p className="alert bad">পেমেন্ট সফল হয়নি। আবার চেষ্টা করুন।</p>}
          {sp.gw === 'cancel' && <p className="alert">পেমেন্ট বাতিল করেছেন।</p>}
          {due.length > 0 && online ? (
            <form action={startOnlinePay.bind(null, slug, s.id)}>
              <div className="list">{due.map((i) => <label key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span><input type="checkbox" name="inv" value={i.id} defaultChecked /> {i.label}</span><b>{taka(i.amount - i.paid)}</b></label>)}</div>
              <div className="actions"><SubmitButton>অনলাইনে পরিশোধ — বিকাশ / নগদ / কার্ড</SubmitButton></div>
            </form>
          ) : due.length > 0 && <div className="list">{due.map((i) => <div key={i.id}><span>{i.label}</span><b>{taka(i.amount - i.paid)}</b></div>)}</div>}
          {total > pendingTotal && (
            <form id="pay" action={reportPayment.bind(null, slug, s.id)} className="card" style={{ background: 'var(--pale)', border: 0, marginTop: 12 }}>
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
          <h3 id="receipts" style={{ marginTop: 14 }}>রসিদ</h3>
          <div className="list">
            {pays.map((p) => <div key={p.id}><span>{bnDate(p.paidOn)} · {p.method}</span><span><b>{taka(p.amount)}</b> <Link className="sm" href={`${base}/receipts/${p.id}`}>দেখুন</Link></span></div>)}
            {!pays.length && <p className="mute">এখনো কোনো রসিদ নেই।</p>}
          </div>
        </div>
      </div>

      {hifz.length > 0 && <div className="card"><HifzHistory logs={hifz} /></div>}

      <div className="g2">
        <div className="card" id="results">
          <h2>পরীক্ষার ফল</h2>
          <div className="list">
            {exs.map((ex) => <div key={ex.id}><span>{ex.name}</span><Link className="btn s" href={`${base}/result/${ex.id}?c=${s.id}`}>রিপোর্ট কার্ড</Link></div>)}
            {!exs.length && <p className="mute">এখনো কোনো ফল প্রকাশিত হয়নি।</p>}
          </div>
        </div>
        <div className="card" id="notices">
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


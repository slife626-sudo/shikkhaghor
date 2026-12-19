import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { admissionApplications, attendance, classes, exams, guardians, invoices, notices, paymentReports, payments, students } from '@/db/schema';
import { MIcon } from '@/components/MobileTabBar';
import { PageHead } from '@/components/PageHead';
import { QuickBar } from '@/components/QuickBar';
import { quickFor } from '@/lib/quick';
import { activeClasses, getConfig, pathEnabled } from '@/lib/config';
import { saLogs, saMembers } from '@/db/schema-staff';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { examProgress } from '@/lib/results';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { feedback } from '@/db/schema-extra';
import { orEmpty } from '@/lib/db-ready';

const WEEK = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const TONES = [['#e3efe9', '#0f5b45'], ['#fdf1d8', '#7a4f00'], ['#e6ecfb', '#2346b8'], ['#f3e8f7', '#7a2e8f']];

/** কর্মচারী হাজিরার টেবিল না থাকলেও ড্যাশবোর্ড যেন না ভাঙে */
async function staffToday(instId: string, today: string) {
  try {
    const [[m], [l]] = await Promise.all([
      db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(saMembers).where(and(eq(saMembers.institutionId, instId), eq(saMembers.active, true))),
      db.select({ n: sql<number>`count(*) filter (where ${saLogs.inAt} is not null)`.mapWith(Number) }).from(saLogs).where(and(eq(saLogs.institutionId, instId), eq(saLogs.date, today))),
    ]);
    return m.n ? { total: m.n, present: l.n } : null;
  } catch { return null; }
}

const MS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];

export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ denied?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, session } = await requireMember(slug);
  const cfg = getConfig(inst.site, inst.type);
  const mob = cfg.mobile.adminTabs;
  const id = inst.id;
  const today = todayBD();
  const y = today.slice(0, 4);
  const m = +today.slice(5, 7);
  const base = `${instBase(slug)}/admin`;
  const money = role !== 'teacher';
  const year = await getCurrentYear(id);

  const [[st], [att], [due], byMonthPaid, byMonthDue, allByClass, recent, latest, [pend], [apps], openExam] = await Promise.all([
    db.select({ total: sql<number>`count(*)`.mapWith(Number), male: sql<number>`count(*) filter (where ${students.gender} = 'male')`.mapWith(Number) })
      .from(students).where(and(eq(students.institutionId, id), eq(students.status, 'active'))),
    db.select({ marked: sql<number>`count(*)`.mapWith(Number), present: sql<number>`count(*) filter (where ${attendance.status} <> 'A')`.mapWith(Number) })
      .from(attendance).where(and(eq(attendance.institutionId, id), eq(attendance.date, today))),
    db.select({ sum: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number), students: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number) })
      .from(invoices).where(and(eq(invoices.institutionId, id), sql`${invoices.amount} > ${invoices.paid}`)),
    money ? db.select({ m: sql<number>`extract(month from ${payments.paidOn})`.mapWith(Number), sum: sql<number>`sum(${payments.amount})`.mapWith(Number) })
      .from(payments).where(and(eq(payments.institutionId, id), gte(payments.paidOn, `${y}-01-01`), lte(payments.paidOn, `${y}-12-31`)))
      .groupBy(sql`1`) : Promise.resolve([]),
    money ? db.select({ m: sql<number>`extract(month from ${invoices.dueDate})`.mapWith(Number), sum: sql<number>`sum(${invoices.amount})`.mapWith(Number) })
      .from(invoices).where(and(eq(invoices.institutionId, id), gte(invoices.dueDate, `${y}-01-01`), lte(invoices.dueDate, `${y}-12-31`)))
      .groupBy(sql`1`) : Promise.resolve([]),
    db.select({ id: classes.id, name: classes.name, n: sql<number>`count(${students.id})`.mapWith(Number) })
      .from(classes).leftJoin(students, and(eq(students.classId, classes.id), eq(students.status, 'active')))
      .where(eq(classes.institutionId, id)).groupBy(classes.id, classes.name, classes.sortOrder).orderBy(asc(classes.sortOrder)),
    money ? db.query.payments.findMany({ where: eq(payments.institutionId, id), orderBy: desc(payments.createdAt), limit: 6, with: { student: true } }) : Promise.resolve([]),
    db.query.notices.findMany({ where: eq(notices.institutionId, id), orderBy: desc(notices.publishedOn), limit: 4 }),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(paymentReports).where(and(eq(paymentReports.institutionId, id), eq(paymentReports.status, 'pending'))),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(admissionApplications).where(and(eq(admissionApplications.institutionId, id), eq(admissionApplications.status, 'new'))),
    year ? db.query.exams.findFirst({ where: and(eq(exams.institutionId, id), eq(exams.yearId, year.id), eq(exams.published, false)), orderBy: desc(exams.createdAt) }) : Promise.resolve(undefined),
  ]);
  const prog = openExam ? await examProgress(id, openExam.id) : 0;
  // পোর্টাল লগইন ছাড়া অভিভাবক (অধ্যয়নরত সন্তান আছে)
  const [noLogin] = role === 'admin'
    ? await db.select({ n: sql<number>`count(distinct ${guardians.id})`.mapWith(Number) }).from(guardians)
      .innerJoin(students, and(eq(students.guardianId, guardians.id), eq(students.status, 'active')))
      .where(and(eq(guardians.institutionId, id), isNull(guardians.userId)))
    : [];
  // নতুন মতামত (টেবিল না থাকলে ০)
  const [fbNew] = role === 'admin' && pathEnabled(cfg, '/feedback')
    ? await orEmpty(db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(feedback).where(and(eq(feedback.institutionId, id), eq(feedback.status, 'new'))))
    : [];
  const [todayPay, staff] = mob ? await Promise.all([
    money ? db.select({ sum: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number), n: sql<number>`count(*)`.mapWith(Number) })
      .from(payments).where(and(eq(payments.institutionId, id), eq(payments.paidOn, today))).then((r) => r[0]) : Promise.resolve(null),
    role === 'admin' && cfg.modules.staffAttendance ? staffToday(id, today) : Promise.resolve(null),
  ]) : [null, null];

  const paid = Array(13).fill(0), exp = Array(13).fill(0);
  byMonthPaid.forEach((r) => { paid[r.m] = r.sum; });
  byMonthDue.forEach((r) => { exp[r.m] = r.sum; });
  const mx = Math.max(1, ...exp, ...paid);
  const byClass = activeClasses(allByClass, cfg); // নিষ্ক্রিয় শ্রেণি চার্টে দেখায় না
  const cm = Math.max(1, ...byClass.map((c) => c.n));

  /* ---------- মোবাইল ড্যাশবোর্ড (অ্যাপের মতো) ---------- */
  const can = (path: string) => pathEnabled(cfg, path);
  const attOn = role !== 'accountant' && can('/attendance');
  type Stat = { label: string; value: string; note: string; cls?: string; noteCls?: string; href?: string };
  const stats = ([
    attOn && { label: 'শিক্ষার্থী উপস্থিত', value: att.marked ? bn(Math.round((att.present * 100) / att.marked)) + '%' : '—', cls: 'vg',
      note: att.marked ? `${bn(att.present)} / ${bn(att.marked)} জন` : 'আজ হাজিরা নেওয়া হয়নি', href: `${base}/attendance` },
    money && todayPay && { label: 'আজকের আদায়', value: taka(todayPay.sum), note: `${bn(todayPay.n)}টি রসিদ`, href: `${base}/fees` },
    staff && { label: 'কর্মচারী হাজিরা', value: `${bn(staff.present)} / ${bn(staff.total)}`, href: `${base}/staff-attendance`,
      note: staff.present >= staff.total ? 'সবাই উপস্থিত' : `${bn(staff.total - staff.present)} জন এখনো আসেননি`, noteCls: staff.present >= staff.total ? undefined : 'vw' },
    money && can('/verify') && { label: 'যাচাই বাকি', value: bn(pend.n), cls: pend.n ? 'vr' : undefined, note: 'মোবাইল পেমেন্ট', href: `${base}/verify` },
    { label: 'মোট শিক্ষার্থী', value: bn(st.total), note: `ছাত্র ${bn(st.male)} · ছাত্রী ${bn(st.total - st.male)}`, href: `${base}/students` },
    money && { label: 'মোট বকেয়া', value: taka(due.sum), cls: due.sum ? 'vr' : undefined, note: `${bn(due.students)} জন শিক্ষার্থী`, href: `${base}/fees` },
    openExam && role !== 'accountant' && { label: 'নম্বর এন্ট্রি', value: bn(prog) + '%', note: openExam.name, href: `${base}/exams` },
    role === 'admin' && can('/admissions') && { label: 'নতুন ভর্তি আবেদন', value: bn(apps.n), note: 'অনলাইনে জমা', href: `${base}/admissions` },
  ].filter(Boolean) as Stat[]).slice(0, 4);
  // মোবাইলেও একই বাছাই (কনফিগারেশন → ড্যাশবোর্ড), প্রথম চারটি
  const quick = quickFor(role, cfg).slice(0, 4).map((q) => ({ href: base + q.path + (q.key === 'fee' ? '?pay=1' : ''), label: q.label, icon: q.icon, t: q.tone }));
  const showApps = role === 'admin' && apps.n > 0 && can('/admissions');
  const showExam = Boolean(openExam) && role !== 'accountant';
  const d = new Date(`${today}T12:00:00Z`);
  const tone = (i: number) => ({ background: TONES[i % 4][0], color: TONES[i % 4][1] });
  const mobileHome = mob && (
    <div className="ma-m mh">
      <div className="mh-head">
        <div className="who">
          <div>
            <span className="lg">{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : inst.name.trim()[0]}</span>
            <span className="nm"><span>আসসালামু আলাইকুম,</span><b>{session.name}</b></span>
          </div>
          {can('/notices') && <Link className="bell" href={`${base}/notices`} aria-label="নোটিশ"><MIcon name="bell" /></Link>}
        </div>
        <div className="ttl"><h1>আজকের সারাংশ</h1><span>{WEEK[d.getUTCDay()]}, {bnDate(today)}</span></div>
      </div>
      <div className="mh-stats">
        {stats.map((x) => (
          <Link key={x.label} href={x.href ?? base}>
            <span>{x.label}</span><b className={x.cls}>{x.value}</b><small className={x.noteCls}>{x.note}</small>
          </Link>
        ))}
      </div>
      {sp.denied && <p className="alert bad" style={{ margin: '14px 14px 0' }}>এই পাতাটি আপনার ভূমিকার জন্য খোলা নয়।</p>}
      {quick.length > 0 && (
        <div className="mh-sec">
          <h2>দ্রুত কাজ</h2>
          <div className="mh-quick">
            {quick.map((q) => <Link key={q.href} href={q.href}><span style={tone(q.t)}><MIcon name={q.icon} /></span>{q.label}</Link>)}
          </div>
        </div>
      )}
      {(showApps || showExam) && (
        <div className="mh-sec">
          <h2>কাজ বাকি</h2>
          <div className="mh-list">
            {showApps && (
              <Link href={`${base}/admissions`}><span className="av2" style={tone(3)}>{bn(apps.n)}</span><span className="tx"><b>নতুন অনলাইন ভর্তি আবেদন</b><span>যাচাই করে রোল দিন</span></span></Link>
            )}
            {showExam && openExam && (
              <Link href={`${base}/exams`}><span className="av2" style={tone(2)}>{bn(prog)}%</span><span className="tx"><b>{openExam.name}</b><span>নম্বর এন্ট্রি {bn(prog)}% সম্পন্ন</span></span></Link>
            )}
          </div>
        </div>
      )}
      <div className="mh-sec">
        <div className="hh"><h2>{money ? 'সাম্প্রতিক আদায়' : 'নোটিশ'}</h2><Link href={money ? `${base}/fees` : `${base}/notices`}>সব দেখুন</Link></div>
        <div className="mh-list">
          {money ? recent.map((p, i) => (
            <Link key={p.id} href={`${base}/receipts/${p.id}`}>
              <span className="av2" style={tone(i)}>{p.student.name.trim()[0]}</span>
              <span className="tx"><b>{p.student.name}</b><span>{p.receiptNo} · {p.method} · {bnDate(p.paidOn)}</span></span>
              <b className="amt">{taka(p.amount)}</b>
            </Link>
          )) : latest.map((n, i) => (
            <Link key={n.id} href={`${base}/notices`}>
              <span className="av2" style={tone(i)}><MIcon name="doc" size={18} /></span>
              <span className="tx"><b>{n.title}</b><span>{bnDate(n.publishedOn)}</span></span>
            </Link>
          ))}
          {(money ? !recent.length : !latest.length) && <p className="mh-empty">{money ? 'এখনো কোনো আদায় নেই।' : 'কোনো নোটিশ নেই।'}</p>}
        </div>
      </div>
      <p className="mh-more">নিচে আরও বিশ্লেষণ</p>
    </div>
  );

  const D = mob ? 'ma-d' : undefined;
  return (
    <>
      {mob ? <div className="ma-d"><PageHead title="ড্যাশবোর্ড" /></div> : <PageHead title="ড্যাশবোর্ড" />}
      <main className="page">
        {mobileHome}
        {sp.denied && <p className={'alert bad ' + (D ?? '')}>এই পাতাটি আপনার ভূমিকার জন্য খোলা নয়।</p>}
        <div className={D}><QuickBar items={quickFor(role, cfg)} base={base} /></div>
        <div className={'tiles ' + (D ?? '')}>
          <div className="tile hi"><span>মোট শিক্ষার্থী</span><b>{bn(st.total)}</b><span>ছাত্র {bn(st.male)} · ছাত্রী {bn(st.total - st.male)}</span></div>
          <div className="tile"><span>আজকের উপস্থিতি</span><b>{att.marked ? bn(Math.round((att.present * 100) / att.marked)) + '%' : '—'}</b><span>{att.marked ? `${bn(att.marked)} জনের হাজিরা নেওয়া হয়েছে` : 'আজ এখনো হাজিরা নেওয়া হয়নি'}</span></div>
          {money && <>
            <div className="tile"><span>{MONTHS[m - 1]} মাসে আদায়</span><b>{taka(paid[m])}</b><span>প্রত্যাশিত {taka(exp[m])}{exp[m] ? ` এর ${bn(Math.round((paid[m] * 100) / exp[m]))}%` : ''}</span></div>
            <div className="tile"><span>মোট বকেয়া</span><b className="bad">{taka(due.sum)}</b><span>{bn(due.students)} জন শিক্ষার্থী</span></div>
          </>}
        </div>

        <div className="g2">
          {money && (
            <div className="card">
              <div className="hd"><h2>মাসভিত্তিক ফি আদায় — {bn(y)}</h2><span className="sm mute"><span className="chip">হালকা = ধার্য</span> <span className="chip" style={{ background: 'var(--acc)', color: '#fff' }}>গাঢ় = আদায়</span></span></div>
              <div style={{ display: 'flex', alignItems: 'end', gap: 6, height: 190, paddingTop: 10 }}>
                {MS.map((label, i) => (
                  <div key={label} title={`${MONTHS[i]}: আদায় ${taka(paid[i + 1])}, ধার্য ${taka(exp[i + 1])}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'end' }}>
                    <div style={{ width: '100%', maxWidth: 34, flex: 1, position: 'relative', display: 'flex', alignItems: 'end' }}>
                      <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${(exp[i + 1] / mx) * 100}%`, background: 'var(--pale)', borderRadius: '5px 5px 0 0' }} />
                      <span style={{ position: 'relative', width: '100%', height: `${(paid[i + 1] / mx) * 100}%`, background: 'var(--acc)', borderRadius: '5px 5px 0 0' }} />
                    </div>
                    <small className="mute" style={{ fontSize: 12 }}>{label}</small>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className={'card ' + (D ?? '')}>
            <h2>আজকের কাজ</h2>
            <div className="list">
              {money && <div><span>অভিভাবকের মোবাইল পেমেন্ট যাচাই বাকি</span><Link className="btn s" href={`${base}/verify`}>{bn(pend.n)}টি দেখুন</Link></div>}
              {noLogin && noLogin.n > 0 && <div><span>{bn(noLogin.n)} জন অভিভাবকের পোর্টাল লগইন চালু হয়নি</span><Link className="btn s" href={`${base}/students/guardian-logins`}>চালু করুন</Link></div>}
              {fbNew && fbNew.n > 0 && <div><span>অভিভাবকের নতুন মতামত ও অভিযোগ</span><Link className="btn s" href={`${base}/feedback`}>{bn(fbNew.n)}টি দেখুন</Link></div>}
              {role === 'admin' && <div><span>নতুন অনলাইন ভর্তি আবেদন</span><Link className="btn s" href={`${base}/admissions`}>{bn(apps.n)}টি দেখুন</Link></div>}
              {openExam && role !== 'accountant' && <div><span>{openExam.name} — নম্বর এন্ট্রি {bn(prog)}% সম্পন্ন</span><Link className="btn s" href={`${base}/exams`}>দেখুন</Link></div>}
              {role !== 'accountant' && <div><span>আজকের হাজিরা</span><Link className="btn s" href={`${base}/attendance`}>হাজিরা খাতা</Link></div>}
              {money && <div><span>{bn(due.students)} জনের বকেয়া আছে</span><Link className="btn s" href={`${base}/fees`}>তালিকা</Link></div>}
            </div>
            {role === 'admin' && (
              <div className="row" style={{ marginTop: 14 }}>
                <Link className="btn p" href={`${base}/students/new`}>নতুন ভর্তি</Link>
                <Link className="btn" href={`${base}/notices`}>নোটিশ দিন</Link>
              </div>
            )}
          </div>
        </div>

        <div className="g2">
          <div className="card">
            <h2>শ্রেণিভিত্তিক শিক্ষার্থী</h2>
            {byClass.map((c) => (
              <div key={c.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,9em) minmax(0,1fr) 2.5em', gap: 10, alignItems: 'center', marginBottom: 6, fontSize: 14 }}>
                <span>{c.name}</span><div className="progress" style={{ height: 12 }}><i style={{ width: `${(c.n / cm) * 100}%` }} /></div><b className="r">{bn(c.n)}</b>
              </div>
            ))}
            {!byClass.length && <p className="mute">এখনো কোনো শ্রেণি নেই — "একাডেমিক সেটআপ" থেকে যোগ করুন।</p>}
          </div>
          {money ? (
            <div className={'card ' + (D ?? '')}>
              <div className="hd"><h2>সাম্প্রতিক আদায়</h2><Link className="btn s" href={`${base}/fees`}>ফি ও বকেয়া</Link></div>
              <div className="list">
                {recent.map((p) => (
                  <div key={p.id}><span>{p.student.name}<br /><small className="mute">{p.receiptNo} · {bnDate(p.paidOn)} · {p.method}</small></span>
                    <span><b>{taka(p.amount)}</b> <Link className="sm" href={`${base}/receipts/${p.id}`}>রসিদ</Link></span></div>
                ))}
                {!recent.length && <p className="mute">এখনো কোনো আদায় নেই।</p>}
              </div>
            </div>
          ) : (
            <div className={'card ' + (D ?? '')}>
              <div className="hd"><h2>নোটিশ</h2><Link className="btn s" href={`${base}/notices`}>সব নোটিশ</Link></div>
              <div className="list">
                {latest.map((n) => <div key={n.id}><span><b>{n.title}</b><br /><small className="mute">{bnDate(n.publishedOn)}</small></span></div>)}
                {!latest.length && <p className="mute">কোনো নোটিশ নেই।</p>}
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

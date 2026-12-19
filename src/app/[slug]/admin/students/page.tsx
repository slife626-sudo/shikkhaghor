import { and, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { classes, guardians, invoices, sections, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import '@/components/report-print.css';
import { activeClasses, getConfig } from '@/lib/config';
import { bn, bnDate, normalizePhone, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';

/**
 * শিক্ষার্থী তালিকা — একই পাতায় খোঁজ, বকেয়া, ছবি, কলাম বাছাই আর প্রিন্ট।
 * ?pay=1 (ড্যাশবোর্ডের "ফি আদায়") — একজনই মিললে সরাসরি তাঁর ফি আদায়ের অংশে।
 */
const COLS = [
  ['photo', 'ছবি', true], ['code', 'আইডি', true], ['roll', 'রোল', true], ['cls', 'শ্রেণি · শাখা', true],
  ['guardian', 'পিতা / অভিভাবক', true], ['phone', 'মোবাইল', true], ['due', 'বকেয়া', true],
  ['gender', 'লিঙ্গ', false], ['dob', 'জন্ম তারিখ', false], ['blood', 'রক্তের গ্রুপ', false], ['address', 'ঠিকানা', false],
  ['admitted', 'ভর্তির তারিখ', false], ['lillah', 'লিল্লাহ', false],
] as const;
type Col = (typeof COLS)[number][0];
const STATUS: Record<string, string> = { active: 'অধ্যয়নরত', left: 'ছেড়ে গেছে', graduated: 'পাস করে বেরিয়েছে', all: 'সবাই' };

export default async function StudentsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; c?: string; s?: string; st?: string; g?: string; view?: string; col?: string | string[]; go?: string; deleted?: string; pay?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug);
  const cfg = getConfig(inst.site, inst.type);
  const P = term(inst.type, inst.site).program;
  const q = (sp.q ?? '').trim();
  const payMode = sp.pay === '1';
  const [allCls, secs, year] = await Promise.all([
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id) }),
    db.query.sections.findMany({ where: eq(sections.institutionId, inst.id) }),
    getCurrentYear(inst.id),
  ]);
  const cls = activeClasses([...allCls].sort((a, b) => a.sortOrder - b.sortOrder), cfg, sp.c); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const c = cls.find((x) => x.id === sp.c);
  const sec = c ? secs.find((x) => x.id === sp.s && x.classId === c.id) : undefined;
  const status = sp.st && STATUS[sp.st] ? sp.st : 'active';
  const gender = sp.g === 'male' || sp.g === 'female' ? sp.g : '';
  const view = sp.view === 'grid' ? 'grid' : 'list';
  // বন্ধ মডিউলের কলাম বাছাইয়েও আসে না
  const cols = COLS.filter(([k]) => k !== 'lillah' || cfg.modules.lillah);
  const chosen = new Set<Col>(((sp.go ? [sp.col ?? []].flat() : cols.filter((x) => x[2]).map((x) => x[0])) as Col[]).filter((k) => cols.some((x) => x[0] === k)));
  const on = (k: Col) => chosen.has(k);

  // খোঁজ: নাম, আইডি, রোল বা অভিভাবকের ফোন
  const rollQ = /^[0-9০-৯]{1,5}$/.test(q) ? Number(q.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))) : null;
  const phone = normalizePhone(q);
  const phoneIds = q && phone.length >= 5
    ? (await db.select({ id: guardians.id }).from(guardians).where(and(eq(guardians.institutionId, inst.id), ilike(guardians.phone, `%${phone}%`)))).map((g) => g.id)
    : [];
  const order = new Map(allCls.map((x) => [x.id, x.sortOrder]));
  const list = (await db.query.students.findMany({
    where: and(
      eq(students.institutionId, inst.id),
      status === 'all' ? undefined : eq(students.status, status as 'active'),
      c ? eq(students.classId, c.id) : undefined,
      sec ? eq(students.sectionId, sec.id) : undefined,
      gender ? eq(students.gender, gender) : undefined,
      q ? or(ilike(students.name, `%${q}%`), eq(students.code, q), rollQ !== null ? eq(students.roll, rollQ) : undefined, phoneIds.length ? inArray(students.guardianId, phoneIds) : undefined) : undefined,
    ),
    with: { class: true, section: true, guardian: true, photo: true },
    limit: 2000,
  })).sort((a, b) => (order.get(a.classId) ?? 0) - (order.get(b.classId) ?? 0) || a.section.name.localeCompare(b.section.name) || a.roll - b.roll);

  const to = (id: string) => `${instBase(slug)}/admin/students/${id}${payMode ? '#pay' : ''}`;
  if (payMode && q && list.length === 1) redirect(to(list[0].id));

  // বকেয়া: কোনো ইনভয়েসই না থাকলে "—" (যেমন প্রাথমিক ডাটা এন্ট্রি), সব শোধ হলে "পরিশোধিত"
  const dues = on('due') && list.length
    ? new Map((await db.select({ id: invoices.studentId, due: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}), 0)`.mapWith(Number), n: sql<number>`count(*)`.mapWith(Number) })
      .from(invoices).where(and(eq(invoices.institutionId, inst.id), inArray(invoices.studentId, list.map((s) => s.id)))).groupBy(invoices.studentId)).map((r) => [r.id, r]))
    : new Map<string, { due: number; n: number }>();
  const Due = ({ id }: { id: string }) => {
    const d = dues.get(id);
    return <span className={d?.due ? 'bad' : d?.n ? 'ok' : 'mute'}>{d?.due ? taka(d.due) : d?.n ? 'পরিশোধিত' : '—'}</span>;
  };

  const title = [q ? `খোঁজ: ${q}` : '', c ? c.name : `সব ${P}`, sec ? `শাখা ${sec.name}` : '', gender === 'male' ? 'ছাত্র' : gender === 'female' ? 'ছাত্রী' : '', STATUS[status]].filter(Boolean).join(' · ');
  const here = `${instBase(slug)}/admin/students`;
  const Photo = ({ url, name }: { url?: string | null; name: string }) =>
    url ? <img className="rp-ph" src={url} alt={name} /> : <span className="rp-ph none">ছবি নেই</span>;
  const Name = ({ id, name }: { id: string; name: string }) => <Link className="rp-name" href={to(id)}><b>{name}</b></Link>;

  return (
    <>
      <PageHead title="শিক্ষার্থী" sub={`${title} · ${bn(list.length)} জন`}>
        <PrintButton fileName={`students-${todayBD()}`} />
        {role === 'admin' && <Link className="btn" href={`${here}/guardian-logins`}>অভিভাবকের লগইন</Link>}
        {role !== 'teacher' && <Link className="btn" href={`${here}/id-cards`}>আইডি কার্ড</Link>}
        {role === 'admin' && <Link className="btn p" href={`${here}/new`}>নতুন ভর্তি</Link>}
      </PageHead>
      <main className="page">
        {sp.deleted && <p className="alert ok">শিক্ষার্থী মুছে ফেলা হয়েছে।</p>}
        {payMode && <p className="alert">ফি আদায়: শিক্ষার্থী খুঁজে নামে চাপুন — সরাসরি ফি আদায়ের অংশ খুলবে।{q && !list.length ? ' কাউকে পাওয়া যায়নি।' : ''}</p>}

        <form className="card noprint" action={here}>
          <input type="hidden" name="go" value="1" />
          {payMode && <input type="hidden" name="pay" value="1" />}
          <div className="fg st-filter">
            <label>খুঁজুন<input name="q" defaultValue={q} placeholder="নাম, রোল, আইডি বা অভিভাবকের ফোন" autoFocus={payMode} /></label>
            <label>{P}<select name="c" defaultValue={c?.id ?? ''}>
              <option value="">সব {P}</option>
              {cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></label>
            <label>শাখা<select name="s" defaultValue={sec?.id ?? ''}>
              <option value="">সব শাখা</option>
              {c && secs.filter((x) => x.classId === c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select></label>
            <label>লিঙ্গ<select name="g" defaultValue={gender}>
              <option value="">সবাই</option><option value="male">ছাত্র</option><option value="female">ছাত্রী</option>
            </select></label>
            <label>অবস্থা<select name="st" defaultValue={status}>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
            <label>ধরন<select name="view" defaultValue={view}>
              <option value="list">তালিকা (টেবিল)</option><option value="grid">ছবির কার্ড</option>
            </select></label>
          </div>
          <details style={{ marginTop: 10 }} open={Boolean(sp.go && sp.col)}>
            <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>তালিকায় কী কী দেখাবে (কলাম)</summary>
            <div className="row" style={{ flexWrap: 'wrap', gap: '4px 16px', marginTop: 8 }}>
              {cols.map(([k, label]) => <label key={k} className="sm"><input type="checkbox" name="col" value={k} defaultChecked={on(k)} /> {label}</label>)}
            </div>
          </details>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn p">খুঁজুন / দেখুন</button>
            <span className="sm mute">{P} বদলালে শাখার তালিকা আসতে একবার "দেখুন" চাপুন। প্রিন্টে ঠিক এই তালিকাটাই আসবে।</span>
          </div>
        </form>

        <div className="card">
          <div className="rp-head">
            <h1>{inst.name}</h1>
            {inst.address && <p>{inst.address}</p>}
            <p className="rp-title">শিক্ষার্থী তালিকা — {title}</p>
            <p>শিক্ষাবর্ষ {bn(year?.name ?? '')} · মোট {bn(list.length)} জন · তারিখ {bnDate(todayBD())}</p>
          </div>
          <p className="sm mute noprint">{bn(list.length)} জন</p>
          {!list.length ? <p className="empty">কোনো শিক্ষার্থী পাওয়া যায়নি।</p> : view === 'grid' ? (
            <div className="rp-grid">
              {list.map((s) => (
                <div key={s.id} className="rp-card">
                  {on('photo') && <Photo url={s.photo?.url} name={s.name} />}
                  <Name id={s.id} name={s.name} />
                  {on('cls') && <small>{s.class.name} · {s.section.name}</small>}
                  {(on('roll') || on('code')) && <small>{on('roll') ? `রোল ${bn(s.roll)}` : ''}{on('roll') && on('code') ? ' · ' : ''}{on('code') ? bn(s.code) : ''}</small>}
                  {on('guardian') && <small>{s.guardian.name}</small>}
                  {on('phone') && <small>{bn(s.guardian.phone)}</small>}
                  {on('dob') && s.dob && <small>জন্ম {bnDate(s.dob)}</small>}
                  {on('blood') && s.bloodGroup && <small>রক্ত {s.bloodGroup}</small>}
                  {on('due') && <small>বকেয়া: <Due id={s.id} /></small>}
                </div>
              ))}
            </div>
          ) : (
            <div className="scroll">
              <table className="rp-tbl stack">
                <thead><tr>
                  <th>ক্র.</th>
                  {on('photo') && <th>ছবি</th>}
                  {on('code') && <th>আইডি</th>}
                  {on('roll') && <th>রোল</th>}
                  <th>নাম</th>
                  {on('cls') && <th>{P} · শাখা</th>}
                  {on('gender') && <th>লিঙ্গ</th>}
                  {on('dob') && <th>জন্ম তারিখ</th>}
                  {on('blood') && <th>রক্ত</th>}
                  {on('guardian') && <th>পিতা / অভিভাবক</th>}
                  {on('phone') && <th>মোবাইল</th>}
                  {on('address') && <th>ঠিকানা</th>}
                  {on('admitted') && <th>ভর্তি</th>}
                  {on('lillah') && <th>লিল্লাহ</th>}
                  {on('due') && <th className="r">বকেয়া</th>}
                </tr></thead>
                <tbody>
                  {list.map((s, i) => (
                    <tr key={s.id}>
                      <td data-l="ক্র.">{bn(i + 1)}</td>
                      {on('photo') && <td data-l="ছবি"><Photo url={s.photo?.url} name={s.name} /></td>}
                      {on('code') && <td data-l="আইডি">{bn(s.code)}</td>}
                      {on('roll') && <td data-l="রোল">{bn(s.roll)}</td>}
                      <td data-l="নাম"><Name id={s.id} name={s.name} />{s.nameEn && <div className="sm mute">{s.nameEn}</div>}</td>
                      {on('cls') && <td data-l={P}>{s.class.name} · {s.section.name}</td>}
                      {on('gender') && <td data-l="লিঙ্গ">{s.gender === 'female' ? 'ছাত্রী' : 'ছাত্র'}</td>}
                      {on('dob') && <td data-l="জন্ম তারিখ">{s.dob ? bnDate(s.dob) : ''}</td>}
                      {on('blood') && <td data-l="রক্ত">{s.bloodGroup ?? ''}</td>}
                      {on('guardian') && <td data-l="অভিভাবক">{s.guardian.name}</td>}
                      {on('phone') && <td data-l="মোবাইল">{bn(s.guardian.phone)}</td>}
                      {on('address') && <td data-l="ঠিকানা" className="sm">{s.address ?? ''}</td>}
                      {on('admitted') && <td data-l="ভর্তি">{bnDate(s.admittedOn)}</td>}
                      {on('lillah') && <td data-l="লিল্লাহ">{s.isLillah ? 'হ্যাঁ' : ''}</td>}
                      {on('due') && <td data-l="বকেয়া" className="r"><Due id={s.id} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="rp-sign"><span>প্রস্তুতকারী</span><span>প্রতিষ্ঠান প্রধান</span></div>
        </div>
      </main>
    </>
  );
}

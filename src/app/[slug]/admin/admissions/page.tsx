import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { statusOf } from '@/components/AdmissionPaper';
import { PageHead } from '@/components/PageHead';
import { REVIEW } from '@/lib/admission';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { admitApplication, assignRolls, rejectApplication } from './actions';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'অনলাইন ভর্তি' };
const ST = { new: 'নতুন', admitted: 'ভর্তি সম্পন্ন', rejected: 'বাতিল' } as const;

export default async function AdmissionsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ok?: string; e?: string; st?: string; sid?: string; c?: string; q?: string; r?: string; n?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const filter = (['new', 'admitted', 'rejected'].includes(sp.st ?? '') ? sp.st : 'new') as keyof typeof ST;
  const base = `${instBase(slug)}/admin/admissions`;
  const T = admissionApplications;

  const where: SQL[] = [eq(T.institutionId, inst.id), eq(T.status, filter)];
  if (sp.c && /^[0-9a-f-]{36}$/.test(sp.c)) where.push(eq(T.classId, sp.c));
  const rv = sp.r === 'pending' ? '' : sp.r && sp.r in REVIEW ? sp.r : null;
  if (rv !== null) where.push(sql`coalesce(${T.data}->>'review', '') = ${rv}`);
  const q = (sp.q ?? '').trim().slice(0, 60);
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
    where.push(or(ilike(T.studentName, like), ilike(T.appNo, like), ilike(T.phone, like), ilike(T.guardianName, like), sql`${T.data}->>'nameEn' ilike ${like}`)!);
  }

  const [apps, allCls, counts] = await Promise.all([
    db.query.admissionApplications.findMany({ where: and(...where), orderBy: desc(T.createdAt), limit: 300 }),
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder), with: { sections: true } }),
    db.select({ st: T.status, n: sql<number>`count(*)`.mapWith(Number) }).from(T).where(eq(T.institutionId, inst.id)).groupBy(T.status),
  ]);
  const cmap = new Map(allCls.map((c) => [c.id, c]));
  const cls = activeClasses(allCls, getConfig(inst.site, inst.type)); // বাছাইয়ে শুধু সক্রিয় শ্রেণি
  const count = (k: string) => counts.find((x) => x.st === k)?.n ?? 0;
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const all = { st: filter, c: sp.c, r: sp.r, q, ...patch };
    for (const [k, v] of Object.entries(all)) if (v) u.set(k, v);
    return `${base}?${u}`;
  };
  const exportUrl = `${base}/export?` + new URLSearchParams(Object.entries({ st: filter, c: sp.c ?? '', r: sp.r ?? '', q }).filter(([, v]) => v));

  return (
    <>
      <PageHead title="অনলাইন ভর্তি">
        <Link className="btn" href={`${base}/settings`}>⚙ ফর্মের সেটিংস</Link>
        <a className="btn" href={exportUrl}>⬇ CSV</a>
        <a className="btn" href={`${instBase(slug)}/apply`} target="_blank">আবেদন ফর্ম ↗</a>
      </PageHead>
      <main className="page">
        {sp.ok === 'admitted' && <p className="alert ok">ভর্তি সম্পন্ন — শিক্ষার্থী তৈরি হয়েছে, ভর্তি ফি ও চলতি মাসের ইনভয়েস বসেছে। {sp.sid && <Link href={`${instBase(slug)}/admin/students/${sp.sid}`}>প্রোফাইল দেখুন</Link>}</p>}
        {sp.ok === 'rejected' && <p className="alert ok">আবেদন বাতিল করা হয়েছে।</p>}
        {sp.ok === 'deleted' && <p className="alert ok">আবেদন মুছে ফেলা হয়েছে।</p>}
        {sp.ok === 'rolls' && <p className="alert ok">{bn(sp.n ?? '0')}টি আবেদনে ভর্তি পরীক্ষার রোল বসেছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {inst.site.admissionOpen === false && <p className="alert">ওয়েবসাইটে অনলাইন আবেদন এখন বন্ধ। চালু করতে <Link href={`${base}/settings`}>ফর্মের সেটিংস</Link> দেখুন।</p>}

        <div className="row">
          {(Object.keys(ST) as (keyof typeof ST)[]).map((k) => (
            <Link key={k} className={'btn s' + (k === filter ? ' p' : '')} href={qs({ st: k })} style={{ flex: 'none' }}>{ST[k]} ({bn(count(k))})</Link>
          ))}
        </div>

        <form className="card row" method="get" action={base}>
          <input type="hidden" name="st" value={filter} />
          <label className="lb">শ্রেণি<select name="c" defaultValue={sp.c ?? ''}><option value="">সব শ্রেণি</option>{cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="lb">যাচাই<select name="r" defaultValue={sp.r ?? ''}><option value="">সব</option>{Object.entries(REVIEW).map(([k, v]) => <option key={k} value={k || 'pending'}>{v}</option>)}</select></label>
          <label className="lb" style={{ flex: '2 1 220px' }}>খুঁজুন<input name="q" defaultValue={q} placeholder="নাম, আবেদন নম্বর বা মোবাইল" /></label>
          <button className="btn p">দেখুন</button>
          {(sp.c || sp.r || q) && <Link className="btn" href={`${base}?st=${filter}`}>সব দেখুন</Link>}
        </form>

        {filter === 'new' && (
          <form action={assignRolls.bind(null, slug)} className="card row">
            <p className="mute sm" style={{ flex: '1 1 100%', margin: 0 }}>ভর্তি পরীক্ষার রোল: বাছাই করা শ্রেণির যেসব নতুন আবেদনে রোল নেই, জমার ক্রমে রোল বসবে (এ বছরের অন্য আবেদনের রোলের সাথে মিলবে না)। প্রবেশপত্রে রোল দেখাবে।</p>
            <label className="lb">শ্রেণি<select name="classId" defaultValue={sp.c ?? ''} required><option value="">বাছাই করুন</option>{cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="lb">শুরুর রোল<input name="start" inputMode="numeric" defaultValue="1001" /></label>
            <button className="btn">রোল বসান</button>
          </form>
        )}

        <div className="card">
          <div className="scroll">
            <table>
              <thead><tr><th></th><th>শিক্ষার্থী</th><th>শ্রেণি</th><th>অভিভাবক</th><th>রোল</th><th>অবস্থা</th><th></th></tr></thead>
              <tbody>
                {apps.map((a) => {
                  const c = cmap.get(a.classId);
                  const st = statusOf(a);
                  return (
                    <tr key={a.id}>
                      <td style={{ width: 52 }}><div className="av" style={{ width: 44, height: 56, borderRadius: 8, fontSize: 16 }}>{a.data.photoUrl ? <img src={a.data.photoUrl} alt="" /> : a.studentName[0]}</div></td>
                      <td>
                        <Link href={`${base}/${a.id}`}><b>{a.studentName}</b></Link>
                        <br /><small className="mute">{a.appNo} · {bnDate(a.createdAt)}{a.data.form !== 'v2' ? ' · পুরোনো ফর্ম' : ''}</small>
                      </td>
                      <td>{c?.name ?? '—'}{a.data.branch && <><br /><small className="mute">{a.data.branch}</small></>}{a.data.residence && <><br /><small className="mute">{a.data.residence}</small></>}</td>
                      <td>{a.guardianName}<br /><small><a href={`tel:${a.phone}`}>{bn(a.phone)}</a></small></td>
                      <td>{a.data.roll ? bn(a.data.roll) : '—'}{a.data.marks && <><br /><small className="mute">নম্বর {bn(a.data.marks)}</small></>}</td>
                      <td><span className="chip">{st.text}</span>{a.data.orphan && a.data.orphan !== 'no' && <span className="chip">ইয়াতীম</span>}</td>
                      <td>
                        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
                          <Link className="btn s" href={`${base}/${a.id}`} style={{ flex: 'none' }}>বিস্তারিত</Link>
                          {a.status === 'new' && c && (
                            <>
                              <form action={admitApplication.bind(null, slug, a.id)} className="row" style={{ flexWrap: 'nowrap', flex: 'none' }}>
                                <select name="sectionId" aria-label="শাখা" style={{ minHeight: 36, padding: '4px 8px', fontSize: 14 }}>{c.sections.map((s) => <option key={s.id} value={s.id}>শাখা {s.name}</option>)}</select>
                                <button className="btn s p" style={{ flex: 'none' }}>ভর্তি</button>
                              </form>
                              <form action={rejectApplication.bind(null, slug, a.id)}><button className="btn s d">বাতিল</button></form>
                            </>
                          )}
                          {a.status === 'admitted' && a.studentId && <Link className="btn s" href={`${instBase(slug)}/admin/students/${a.studentId}`} style={{ flex: 'none' }}>প্রোফাইল</Link>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!apps.length && <p className="empty">কোনো আবেদন নেই।</p>}
          {apps.length === 300 && <p className="mute sm">প্রথম ৩০০টি দেখানো হচ্ছে — শ্রেণি বা খোঁজ দিয়ে ছোট করুন।</p>}
        </div>
      </main>
    </>
  );
}

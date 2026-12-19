import { and, asc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, guardians, students, users } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import { activeClasses, getConfig } from '@/lib/config';
import { bn } from '@/lib/format';
import { siteOrigin, staticOrigin } from '@/lib/origin';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { enableGuardianLogins } from './actions';

export const metadata = { title: 'অভিভাবকের লগইন' };

export default async function GuardianLogins({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string; f?: string; v?: string; ok?: string; fail?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/students/guardian-logins`;
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type));
  const c = cls.find((x) => x.id === sp.c);
  const f = sp.f === 'on' || sp.f === 'off' || sp.f === 'first' ? sp.f : 'off';
  const slips = sp.v === 'slips';

  // অধ্যয়নরত সন্তান আছে এমন অভিভাবক, সন্তানদের নামসহ
  const rows = await db.select({
    g: guardians, must: users.mustChangePassword,
    kids: sql<string>`string_agg(${students.name} || ' (' || ${classes.name} || ', রোল ' || ${students.roll} || ')', ', ' order by ${classes.sortOrder}, ${students.roll})`,
  }).from(guardians)
    .innerJoin(students, and(eq(students.guardianId, guardians.id), eq(students.status, 'active')))
    .innerJoin(classes, eq(classes.id, students.classId))
    .leftJoin(users, eq(users.id, guardians.userId))
    .where(and(eq(guardians.institutionId, inst.id), c ? sql`exists (select 1 from ${students} s2 where s2.guardian_id = ${guardians.id} and s2.class_id = ${c.id} and s2.status = 'active')` : undefined))
    .groupBy(guardians.id, users.mustChangePassword)
    .orderBy(asc(guardians.name));
  const on = rows.filter((r) => r.g.userId), first = on.filter((r) => r.must);
  const shown = f === 'on' ? on : f === 'first' ? first : rows.filter((r) => !r.g.userId);
  const here = `${base}?f=${f}${c ? `&c=${c.id}` : ''}`;
  const loginUrl = `${(staticOrigin() ?? (await siteOrigin())).replace(/^https?:\/\//, '')}/login`;

  if (slips) {
    return (
      <>
        <PageHead title="অভিভাবকের লগইন স্লিপ"><Link className="btn" href={here}>← তালিকা</Link><PrintButton /></PageHead>
        <main className="page">
          <p className="sm mute noprint">"{f === 'on' ? 'চালু' : f === 'first' ? 'প্রথম লগইন বাকি' : 'চালু নয়'}" তালিকার {bn(shown.length)} জন। পাসওয়ার্ডের ঘরে হাতে অস্থায়ী পাসওয়ার্ড লিখে কেটে দিন।</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            {shown.map((r) => (
              <div key={r.g.id} style={{ border: '1px dashed #666', padding: '10px 12px', breakInside: 'avoid', fontSize: 13, background: '#fff' }}>
                <b style={{ fontSize: 15 }}>{inst.name} — অভিভাবক পোর্টাল</b><br />
                অভিভাবক: <b>{r.g.name}</b><br />
                <span className="mute">{bn(r.kids)}</span><br />
                ঠিকানা: <b>{loginUrl}</b><br />
                লগইন আইডি (মোবাইল): <b>{bn(r.g.phone)}</b><br />
                অস্থায়ী পাসওয়ার্ড: ____________________<br />
                <span style={{ fontSize: 11 }}>প্রথম লগইনে নিজের পাসওয়ার্ড বানাবেন। পোর্টালে হাজিরা, ফলাফল, ফি ও রসিদ, রুটিন, নোটিশ দেখা ও মতামত দেওয়া যায়।</span>
              </div>
            ))}
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <PageHead title="অভিভাবকের লগইন" sub={`${bn(on.length)} / ${bn(rows.length)} জনের চালু`}>
        <Link className="btn" href={`${instBase(slug)}/admin/students`}>← শিক্ষার্থী</Link>
        <Link className="btn" href={`${here}&v=slips`}>লগইন স্লিপ প্রিন্ট</Link>
      </PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">{bn(sp.ok)} জন অভিভাবকের লগইন চালু হয়েছে।{sp.fail ? ` ${bn(sp.fail)} জনের হয়নি (মোবাইল নম্বর ঠিক আছে কি না দেখুন)।` : ''} এখন তাঁদের মোবাইল নম্বর ও অস্থায়ী পাসওয়ার্ড জানিয়ে দিন — "লগইন স্লিপ প্রিন্ট" কাজে লাগবে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card row noprint" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Link className={'btn s' + (f === 'off' ? ' p' : '')} href={`${base}?f=off${c ? `&c=${c.id}` : ''}`}>চালু নয় ({bn(rows.length - on.length)})</Link>
          <Link className={'btn s' + (f === 'on' ? ' p' : '')} href={`${base}?f=on${c ? `&c=${c.id}` : ''}`}>চালু ({bn(on.length)})</Link>
          <Link className={'btn s' + (f === 'first' ? ' p' : '')} href={`${base}?f=first${c ? `&c=${c.id}` : ''}`}>প্রথম লগইন বাকি ({bn(first.length)})</Link>
          <form action={base} className="row" style={{ marginLeft: 'auto', gap: 6 }}>
            <input type="hidden" name="f" value={f} />
            <select name="c" defaultValue={c?.id ?? ''} aria-label="শ্রেণি"><option value="">সব শ্রেণি</option>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <button className="btn s">দেখুন</button>
          </form>
        </div>

        <form className="card" action={enableGuardianLogins.bind(null, slug, here)}>
          {f === 'off' && shown.length > 0 && (
            <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
              <label className="lb">সবার জন্য একটা অস্থায়ী পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)<input name="password" required minLength={8} autoComplete="new-password" /></label>
              <SubmitButton>টিক দেওয়াদের লগইন চালু করুন</SubmitButton>
              <span className="sm mute">প্রথম লগইনে প্রত্যেকে নিজের পাসওয়ার্ড বানাবেন। কারও মোবাইলে আগে থেকে অ্যাকাউন্ট থাকলে (যেমন শিক্ষক) সেটাই যুক্ত হবে, তাঁর পাসওয়ার্ড বদলাবে না।</span>
            </div>
          )}
          <div className="scroll"><table className="tbl">
            <thead><tr>{f === 'off' && <th style={{ width: 30 }}></th>}<th>অভিভাবক</th><th>মোবাইল (লগইন আইডি)</th><th>সন্তান</th><th>অবস্থা</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.g.id}>
                {f === 'off' && <td><input type="checkbox" name="g" value={r.g.id} defaultChecked aria-label={r.g.name} /></td>}
                <td>{r.g.name}</td>
                <td>{bn(r.g.phone)}</td>
                <td className="sm">{bn(r.kids)}</td>
                <td>{!r.g.userId ? <span className="mute">চালু নয়</span> : r.must ? <span>চালু · প্রথম লগইন বাকি</span> : <span className="ok">চালু · ব্যবহার করছেন</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!shown.length && <p className="empty">এই তালিকায় কেউ নেই।</p>}
        </form>
        <p className="sm mute">একজনের পাসওয়ার্ড ভুলে গেলে: শিক্ষার্থীর প্রোফাইল → "অভিভাবকের লগইন" → পাসওয়ার্ড রিসেট।</p>
      </main>
    </>
  );
}

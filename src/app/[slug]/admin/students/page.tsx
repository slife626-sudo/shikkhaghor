import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { classes, guardians, invoices, sections, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, normalizePhone, taka } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { instBase } from '@/lib/paths';
import { activeClasses, getConfig } from '@/lib/config';

export default async function StudentsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; c?: string; st?: string; deleted?: string; pay?: string }>;
}) {
  const { slug } = await params;
  const { q: rawQ = '', c = '', st = 'active', deleted, pay } = await searchParams;
  const q = rawQ.trim();
  // ড্যাশবোর্ডের "ফি আদায়" থেকে এলে: একজনই মিললে সরাসরি তাঁর ফি আদায়ের অংশে
  const payMode = pay === '1';
  const rollQ = /^[0-9০-৯]{1,5}$/.test(q) ? Number(q.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))) : null;
  const status = (['active', 'left', 'graduated'].includes(st) ? st : 'active') as 'active' | 'left' | 'graduated';
  const { inst, role } = await requireMember(slug);
  const P = term(inst.type, inst.site).program;

  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const phone = normalizePhone(q);
  const due = sql<number>`coalesce((select sum(${invoices.amount} - ${invoices.paid}) from ${invoices} where ${invoices.studentId} = ${students.id}), 0)`.mapWith(Number);
  // কোনো ইনভয়েসই নেই (যেমন প্রাথমিক ডাটা এন্ট্রি) — তখন "পরিশোধিত" নয়, "—"
  const billed = sql<number>`(select count(*) from ${invoices} where ${invoices.studentId} = ${students.id})`.mapWith(Number);

  const rows = await db
    .select({
      id: students.id, code: students.code, name: students.name, roll: students.roll,
      cls: classes.name, sec: sections.name, guardian: guardians.name, phone: guardians.phone, due, billed,
    })
    .from(students)
    .innerJoin(classes, eq(classes.id, students.classId))
    .innerJoin(sections, eq(sections.id, students.sectionId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(
      eq(students.institutionId, inst.id),
      eq(students.status, status),
      c ? eq(students.classId, c) : undefined,
      q ? or(ilike(students.name, `%${q}%`), eq(students.code, q), rollQ !== null ? eq(students.roll, rollQ) : undefined, phone.length >= 5 ? ilike(guardians.phone, `%${phone}%`) : undefined) : undefined,
    ))
    .orderBy(asc(classes.sortOrder), asc(sections.name), asc(students.roll))
    .limit(500);
  const to = (id: string) => `${instBase(slug)}/admin/students/${id}${payMode ? '#pay' : ''}`;
  if (payMode && q && rows.length === 1) redirect(to(rows[0].id));

  return (
    <>
      <PageHead title="শিক্ষার্থী"><Link className="btn" href={`${instBase(slug)}/admin/students/print?${new URLSearchParams({ ...(q ? { q } : {}), ...(c ? { c } : {}), st: status })}`}>এই তালিকা প্রিন্ট / ছবিসহ</Link>{role !== 'teacher' && <Link className="btn" href={`${instBase(slug)}/admin/students/id-cards`}>আইডি কার্ড</Link>}{role === 'admin' && <Link className="btn p" href={`${instBase(slug)}/admin/students/new`}>নতুন ভর্তি</Link>}</PageHead>
      <main className="page">
        {deleted && <p className="alert ok">শিক্ষার্থী মুছে ফেলা হয়েছে।</p>}
        {payMode && <p className="alert">ফি আদায়: শিক্ষার্থী খুঁজে নামে চাপুন — সরাসরি ফি আদায়ের অংশ খুলবে।{q && !rows.length ? ' কাউকে পাওয়া যায়নি।' : ''}</p>}
        <form className="card row">
          {payMode && <input type="hidden" name="pay" value="1" />}
          <label className="lb">খুঁজুন<input name="q" defaultValue={q} placeholder="নাম, রোল, আইডি বা অভিভাবকের ফোন" autoFocus={payMode} /></label>
          <label className="lb">{P}
            <select name="c" defaultValue={c}><option value="">সব {P}</option>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
          <label className="lb">অবস্থা
            <select name="st" defaultValue={status}><option value="active">অধ্যয়নরত</option><option value="left">ছেড়ে গেছে</option><option value="graduated">পাস করে বেরিয়েছে</option></select>
          </label>
          <button className="btn">খুঁজুন</button>
        </form>
        <div className="card">
          <p className="sm mute">{bn(rows.length)} জন</p>
          {rows.length ? (
            <div className="scroll"><table className="stack">
              <thead><tr><th>আইডি</th><th>নাম</th><th>{P}</th><th>রোল</th><th>অভিভাবক</th><th>ফোন</th><th className="r">বকেয়া</th></tr></thead>
              <tbody>{rows.map((s) => (
                <tr key={s.id}>
                  <td data-l="আইডি">{bn(s.code)}</td>
                  <td data-l="নাম"><Link href={to(s.id)}><b>{s.name}</b></Link></td>
                  <td data-l={P}>{s.cls} · {s.sec}</td>
                  <td data-l="রোল">{bn(s.roll)}</td>
                  <td data-l="অভিভাবক">{s.guardian}</td>
                  <td data-l="ফোন">{bn(s.phone)}</td>
                  <td data-l="বকেয়া" className={'r ' + (s.due ? 'bad' : s.billed ? 'ok' : 'mute')}>{s.due ? taka(s.due) : s.billed ? 'পরিশোধিত' : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="empty">কোনো শিক্ষার্থী পাওয়া যায়নি।</p>}
        </div>
      </main>
    </>
  );
}

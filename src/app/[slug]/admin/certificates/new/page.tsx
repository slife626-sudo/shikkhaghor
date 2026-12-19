import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { academicYears, admissionApplications, invoices, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { CERT_FIELDS, certTitle, DEFAULT_TEMPLATES, isCertKind, renderTemplate } from '@/lib/certificate';
import { getConfig } from '@/lib/config';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { issueCertificate } from '../actions';

export const metadata = { title: 'নতুন সনদ' };

export default async function NewCert({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ kind?: string; st?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  if (!isCertKind(sp.kind) || !/^[0-9a-f-]{36}$/i.test(sp.st ?? '')) notFound();
  const kind = sp.kind;
  const s = await db.query.students.findFirst({ where: and(eq(students.id, sp.st!), eq(students.institutionId, inst.id)), with: { class: true, section: true, guardian: true } });
  if (!s) notFound();
  const [year, [app], due] = await Promise.all([
    db.query.academicYears.findFirst({ where: eq(academicYears.id, s.yearId) }),
    db.select({ d: admissionApplications.data }).from(admissionApplications).where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.studentId, s.id))).orderBy(desc(admissionApplications.createdAt)).limit(1),
    db.query.invoices.findMany({ where: eq(invoices.studentId, s.id), columns: { amount: true, paid: true } }),
  ]);
  const dues = due.reduce((a, i) => a + i.amount - i.paid, 0);
  const d = app?.d ?? {};
  // অভিভাবক "পিতা" হলে তার নাম; অনলাইন আবেদন থাকলে সেখান থেকে পিতা-মাতার নাম
  const vars: Record<string, string> = {
    name: s.name, father: d.fatherBn || (d.guardianIs !== 'mother' && d.guardianIs !== 'other' ? s.guardian.name : '') || '',
    mother: d.motherBn || '', child: s.gender === 'female' ? 'কন্যা' : 'পুত্র', address: s.address ?? '',
    class: s.class.name, section: s.section.name, roll: bn(s.roll), id: bn(s.code), dob: s.dob ? bnDate(s.dob) : '',
    admitted: bnDate(s.admittedOn), session: bn(year?.name ?? ''), exam: '', result: '', reason: '', inst: inst.name,
  };
  const tpl = getConfig(inst.site, inst.type).certTemplates[kind] || DEFAULT_TEMPLATES[kind];
  const body = renderTemplate(tpl, vars);
  const back = `${instBase(slug)}/admin/certificates/new?kind=${kind}&st=${s.id}`;

  return (
    <>
      <PageHead title={`${certTitle(kind)} — ${s.name}`} sub={`${s.class.name} · ${s.section.name} · রোল ${bn(s.roll)}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/certificates`}>← সনদপত্র</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {kind === 'transfer' && dues > 0 && <p className="alert bad">এই শিক্ষার্থীর {taka(dues)} বকেয়া আছে। ছাড়পত্রের লেখায় "কোনো পাওনা নেই" থাকলে আগে বকেয়া আদায় করুন বা লেখা বদলান।</p>}
        <form className="card" action={issueCertificate.bind(null, slug, back)}>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="studentId" value={s.id} />
          <div className="fg">
            <label>শিরোনাম<input name="title" defaultValue={certTitle(kind)} /></label>
            <label>ইস্যুর তারিখ<input type="date" name="issuedOn" defaultValue={todayBD()} required /></label>
            <label>নাম (রেজিস্টারে)<input name="f_name" defaultValue={vars.name} required /></label>
            <label>পিতার নাম (রেজিস্টারে)<input name="f_father" defaultValue={vars.father} /></label>
            <input type="hidden" name="f_class" value={vars.class} />
            <input type="hidden" name="f_section" value={vars.section} />
            <input type="hidden" name="f_roll" value={vars.roll} />
            <input type="hidden" name="f_id" value={vars.id} />
            <input type="hidden" name="f_session" value={vars.session} />
          </div>
          <label className="lb" style={{ marginTop: 12 }}>সনদের লেখা
            <textarea name="body" defaultValue={body} rows={14} style={{ width: '100%', fontFamily: 'inherit', lineHeight: 1.7 }} />
          </label>
          <p className="sm mute">"………" মানে তথ্য পাওয়া যায়নি (যেমন মাতার নাম, পরীক্ষা, ফলাফল, কারণ) — হাতে লিখে দিন বা অংশটা মুছে দিন; ফাঁকা থাকলে ইস্যু হবে না। স্থায়ীভাবে লেখা বদলাতে "সনদের লেখা" পাতায় যান।
            ঘরগুলো: {CERT_FIELDS.map((f) => `{${f.key}}`).join(' ')}</p>
          {kind === 'transfer' && s.status === 'active' && <label className="sm" style={{ marginTop: 8 }}><input type="checkbox" name="markLeft" defaultChecked /> শিক্ষার্থীকে "প্রতিষ্ঠান ছেড়েছে" হিসেবে চিহ্নিত করো</label>}
          <div className="row" style={{ marginTop: 12 }}><SubmitButton>ইস্যু করুন ও প্রিন্ট</SubmitButton></div>
        </form>
      </main>
    </>
  );
}

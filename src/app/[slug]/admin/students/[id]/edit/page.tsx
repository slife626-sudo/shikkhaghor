import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { academicYears, classes, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { StudentFields } from '@/components/StudentFields';
import { SubmitButton } from '@/components/SubmitButton';
import { instBase } from '@/lib/paths';
import { activeClasses, getConfig } from '@/lib/config';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { editStudent } from '../../actions';

export const metadata = { title: 'তথ্য সম্পাদনা' };

export default async function EditStudent({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ e?: string }>;
}) {
  const { slug, id } = await params;
  const { e } = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const s = await db.query.students.findFirst({ where: and(eq(students.id, id), eq(students.institutionId, inst.id)), with: { guardian: true, photo: true } });
  if (!s) notFound();
  const year = await db.query.academicYears.findFirst({ where: eq(academicYears.id, s.yearId) });
  // নিষ্ক্রিয় শ্রেণি বাদ — শুধু শিক্ষার্থীর এখনকার শ্রেণিটা থাকে
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder), with: { sections: true } }), getConfig(inst.site, inst.type), s.classId);
  const sections = cls.flatMap((c) => c.sections.map((x) => ({ id: x.id, label: `${c.name} · ${x.name}` })));

  return (
    <>
      <PageHead title={`সম্পাদনা — ${s.name}`}><Link className="btn" href={`${instBase(slug)}/admin/students/${s.id}`}>← প্রোফাইল</Link></PageHead>
      <main className="page">
        {e && <p className="alert bad">{e}</p>}
        <form action={editStudent.bind(null, slug, s.id)} className="card">
          <StudentFields slug={slug} institutionId={inst.id} program={term(inst.type, inst.site).program} sections={sections}
            d={{ ...s, guardianName: s.guardian.name, guardianPhone: s.guardian.phone, photoUrl: s.photo?.url }} session={year?.name ?? ''} />
          <p className="sm mute">শাখা বদলালে নতুন শাখায় শেষ রোল নম্বর দেওয়া হবে; শিক্ষার্থীর আইডি বদলাবে না। মোবাইল নম্বর বদলালে অভিভাবক হিসেবে নতুন নম্বর যুক্ত হবে।</p>
          <div className="actions"><SubmitButton>সেভ করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}

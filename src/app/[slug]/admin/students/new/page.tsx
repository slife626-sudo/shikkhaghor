import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { StudentFields } from '@/components/StudentFields';
import { SubmitButton } from '@/components/SubmitButton';
import { activeClasses, getConfig } from '@/lib/config';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { admitStudent } from '../actions';

export const metadata = { title: 'নতুন ভর্তি' };

export default async function NewStudent({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string }> }) {
  const { slug } = await params;
  const { e } = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  // নিষ্ক্রিয় শ্রেণিতে নতুন ভর্তি নয়
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder), with: { sections: true } }), getConfig(inst.site, inst.type));
  const year = await getCurrentYear(inst.id);
  const sections = cls.flatMap((c) => c.sections.map((s) => ({ id: s.id, label: `${c.name} · ${s.name}` })));

  return (
    <>
      <PageHead title="নতুন ভর্তি" />
      <main className="page">
        {e && <p className="alert bad">{e}</p>}
        <form action={admitStudent.bind(null, slug)} className="card">
          <StudentFields slug={slug} institutionId={inst.id} program={term(inst.type, inst.site).program} sections={sections} session={year?.name ?? ''} />
          <div className="actions"><SubmitButton>ভর্তি সম্পন্ন করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}

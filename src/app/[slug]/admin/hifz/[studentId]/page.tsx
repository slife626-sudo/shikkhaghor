import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { hifzLogs, students } from '@/db/schema';
import { HifzHistory } from '@/components/HifzHistory';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'হিফজের খাতা' };

export default async function HifzStudent({ params }: { params: Promise<{ slug: string; studentId: string }> }) {
  const { slug, studentId } = await params;
  const { inst } = await requireMember(slug, ['admin', 'teacher']);
  const s = await db.query.students.findFirst({ where: and(eq(students.id, studentId), eq(students.institutionId, inst.id)), with: { class: true, section: true } });
  if (!s) notFound();
  const logs = await db.query.hifzLogs.findMany({ where: eq(hifzLogs.studentId, s.id), orderBy: desc(hifzLogs.date), limit: 90 });
  return (
    <>
      <PageHead title={`হিফজের খাতা — ${s.name}`} sub={`${s.class.name} · শাখা ${s.section.name} · রোল ${bn(s.roll)}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/hifz?s=${s.sectionId}`}>← দৈনিক সবক</Link><PrintButton />
      </PageHead>
      <main className="page"><div className="card"><HifzHistory logs={logs} /></div></main>
    </>
  );
}

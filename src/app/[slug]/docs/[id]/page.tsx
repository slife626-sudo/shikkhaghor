import { and, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { files } from '@/db/schema';
import { PdfViewer } from '@/components/PdfViewer';
import { SiteFrame } from '@/components/SiteFrame';
import { bnDate } from '@/lib/format';
import { canSeeInstitutionFiles, getInstitution } from '@/lib/tenant';

async function load(slug: string, id: string) {
  const inst = await getInstitution(slug);
  if (!inst || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const f = await db.query.files.findFirst({ where: and(eq(files.id, id), eq(files.institutionId, inst.id), eq(files.kind, 'pdf')) });
  return f ? { inst, f } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }): Promise<Metadata> {
  const { slug, id } = await params;
  const r = await load(slug, id);
  return r ? { title: { absolute: `${r.f.name} — ${r.inst.name}` } } : {};
}

/** প্রতিষ্ঠানের নিজের ডিজাইনে PDF — ঠিকানা থাকে প্রতিষ্ঠানের, Google Drive-এর কোনো চিহ্ন নেই */
export default async function DocPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) notFound();
  if (!r.f.isPublic && !(await canSeeInstitutionFiles(r.inst.id))) notFound();

  return (
    <SiteFrame inst={r.inst}>
      <main style={{ padding: '20px max(3vw,12px) 40px', background: '#f1f3f8' }}>
        <div style={{ maxWidth: 900, margin: '0 auto 14px' }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{r.f.name.replace(/\.pdf$/i, '')}</h1>
          <small className="mute">প্রকাশ: {bnDate(r.f.createdAt)}</small>
        </div>
        <PdfViewer src={`/f/${r.f.id}`} />
      </main>
    </SiteFrame>
  );
}

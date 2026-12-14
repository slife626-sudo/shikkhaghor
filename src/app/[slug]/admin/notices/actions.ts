'use server';
import { cleanRichInput } from '@/lib/rich-text';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { files, notices } from '@/db/schema';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { requireMember } from '@/lib/tenant';

export async function createNotice(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  const p = z.object({
    title: z.string().trim().min(2),
    body: z.string().trim().default(''),
    audience: z.enum(['all', 'guardian', 'teacher']),
    attachmentFileId: z.string().uuid().optional().or(z.literal('')),
  }).parse(Object.fromEntries(fd));
  const isPublic = fd.get('isPublic') === 'on';

  let attachment: string | null = null;
  if (p.attachmentFileId) {
    const f = await db.query.files.findFirst({ where: and(eq(files.id, p.attachmentFileId), eq(files.institutionId, inst.id)) });
    if (f) {
      attachment = f.id;
      // নোটিশ পাবলিক হলে তার PDF-ও পাবলিক
      if (f.isPublic !== isPublic) await db.update(files).set({ isPublic }).where(eq(files.id, f.id));
    }
  }
  await db.insert(notices).values({
    institutionId: inst.id, title: p.title, body: cleanRichInput(p.body), audience: p.audience, isPublic,
    attachmentFileId: attachment, publishedOn: todayBD(), createdBy: session.uid,
  });
  revalidatePath(`/${slug}`, 'layout');
}

export async function deleteNotice(slug: string, id: string) {
  const pm = await permsFor(slug, ['admin']);
  const { inst } = pm;
  // কে মুছতে পারবেন: কনফিগারেশন → অনুমতি
  if (!pm.canDelete) redirect(`${instBase(slug)}/admin/notices?e=` + encodeURIComponent('নোটিশ মোছার অনুমতি আপনার নেই'));
  await db.delete(notices).where(and(eq(notices.id, id), eq(notices.institutionId, inst.id)));
  revalidatePath(`/${slug}`, 'layout');
}

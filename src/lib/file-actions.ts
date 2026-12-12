'use server';
import { z } from 'zod';
import { db } from '@/db';
import { files } from '@/db/schema';
import { driveMeta, institutionFolder } from './drive';
import { memberOrNull } from './tenant';

/** Blob-এ ছবি আপলোড শেষ হলে ডেটাবেসে রেকর্ড */
export async function registerBlob(slug: string, b: { url: string; pathname: string; contentType: string; size: number; name: string; isPublic?: boolean }) {
  const ctx = await memberOrNull(slug);
  if (!ctx) throw new Error('অনুমতি নেই');
  const p = z.object({
    url: z.string().url().refine((u) => new URL(u).hostname.endsWith('.blob.vercel-storage.com'), 'Blob URL নয়'),
    pathname: z.string().startsWith(`${ctx.inst.id}/`),
    contentType: z.string().startsWith('image/'),
    size: z.number().int().nonnegative(),
    name: z.string().max(200),
    isPublic: z.boolean().optional(),
  }).parse(b);
  const [f] = await db.insert(files).values({
    institutionId: ctx.inst.id, kind: 'image', storage: 'blob', key: p.pathname, url: p.url,
    name: p.name, mime: p.contentType, size: p.size, isPublic: p.isPublic ?? true, uploadedBy: ctx.session.uid,
  }).returning({ id: files.id, url: files.url });
  return f;
}

/** Drive-এ PDF আপলোড শেষ হলে: ফাইলটা সত্যিই এই প্রতিষ্ঠানের ফোল্ডারে আছে কিনা যাচাই করে রেকর্ড */
export async function registerDrive(slug: string, driveId: string, isPublic: boolean) {
  const ctx = await memberOrNull(slug, ['admin', 'teacher', 'accountant']);
  if (!ctx) throw new Error('অনুমতি নেই');
  const folder = await institutionFolder(ctx.inst);
  const meta = await driveMeta(driveId);
  if (!meta.parents?.includes(folder)) throw new Error('ফাইলটা এই প্রতিষ্ঠানের ফোল্ডারে নেই');
  if (meta.mimeType !== 'application/pdf') throw new Error('শুধু PDF রাখা যাবে');
  const [f] = await db.insert(files).values({
    institutionId: ctx.inst.id, kind: 'pdf', storage: 'drive', key: meta.id, name: meta.name,
    mime: meta.mimeType, size: Number(meta.size ?? 0), isPublic, uploadedBy: ctx.session.uid,
  }).returning({ id: files.id, name: files.name });
  return f;
}

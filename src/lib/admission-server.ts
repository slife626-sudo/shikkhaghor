import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { put } from '@vercel/blob';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { admissionApplications, files } from '@/db/schema';
import { FILE_MAX_BYTES } from './admission';
import { UserError } from './users';

const secret = () => process.env.AUTH_SECRET || 'shikkhaghor-admission';
const sig = (id: string) => createHmac('sha256', secret()).update('admission:' + id).digest('hex').slice(0, 20);

/** আবেদনের কপি দেখার লিংকের টোকেন — আবেদন নম্বর আন্দাজ করে অন্যের তথ্য দেখা যায় না */
export const copyToken = (id: string) => `${id}.${sig(id)}`;

export async function applicationByToken(institutionId: string, token: string) {
  const [id, s] = String(token).split('.');
  if (!id || !s || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const want = Buffer.from(sig(id)), got = Buffer.from(s);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [a] = await db.select().from(admissionApplications)
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, institutionId))).limit(1);
  return a ?? null;
}

const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** ফর্ম থেকে আসা একটি ফাইল (ব্রাউজারে আগেই ছোট করা) — না থাকলে null */
export function pickImage(fd: FormData, name: string, label: string) {
  const f = fd.get(name);
  if (!f || typeof f === 'string' || f.size === 0) return null;
  if (!OK_TYPES.includes(f.type)) throw new UserError(`${label}: শুধু JPG, PNG বা WebP ছবি দেওয়া যাবে`);
  if (f.size > FILE_MAX_BYTES) throw new UserError(`${label}: ফাইল অনেক বড় — ছোট ছবি দিন`);
  return f;
}

/** Vercel Blob-এ রেখে files টেবিলে রেকর্ড — এই প্রতিষ্ঠানের admission ফোল্ডারে */
export async function storeImage(institutionId: string, appNo: string, kind: string, f: File) {
  const ext = f.type === 'image/png' ? 'png' : f.type === 'image/jpeg' ? 'jpg' : 'webp';
  const b = await put(`${institutionId}/admission/${appNo}-${kind}.${ext}`, f, { access: 'public', addRandomSuffix: true, contentType: f.type });
  const [rec] = await db.insert(files).values({
    institutionId, kind: 'image', storage: 'blob', key: b.pathname, url: b.url,
    name: `${appNo}-${kind}.${ext}`, mime: f.type, size: f.size, isPublic: false,
  }).returning({ id: files.id, url: files.url });
  return { id: rec.id, url: rec.url ?? b.url };
}

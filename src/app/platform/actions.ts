'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { normalizePhone, todayBD } from '@/lib/format';
import { createInstitution } from '@/lib/setup';
import { requirePlatform } from '@/lib/tenant';

const schema = z.object({
  name: z.string().trim().min(2),
  type: z.enum(['school', 'college', 'alia', 'qawmi', 'coaching']),
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  headName: z.string().trim().optional(),
  adminName: z.string().trim().min(2),
  adminPhone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/, 'মোবাইল নম্বর ১১ সংখ্যার হতে হবে')),
  adminPassword: z.string().min(8),
});

export async function addInstitution(fd: FormData) {
  await requirePlatform();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) redirect('/platform?e=' + encodeURIComponent('ফর্মের তথ্য সঠিক নয়: ' + p.error.issues.map((i) => i.path.join('.')).join(', ')));
  const exists = await db.query.institutions.findFirst({ where: eq(institutions.slug, p.data.slug) });
  if (exists) redirect('/platform?e=' + encodeURIComponent('এই ওয়েব ঠিকানা আগেই নেওয়া হয়েছে'));
  let error = '';
  try {
    await createInstitution({ ...p.data, year: +todayBD().slice(0, 4) });
  } catch (e) {
    error = e instanceof Error ? e.message : 'তৈরি করা যায়নি';
  }
  if (error) redirect('/platform?e=' + encodeURIComponent(error));
  revalidatePath('/platform');
  redirect('/platform?ok=1');
}

export async function setStatus(fd: FormData) {
  await requirePlatform();
  const status = z.enum(['trial', 'active', 'suspended']).parse(fd.get('status'));
  await db.update(institutions).set({ status }).where(eq(institutions.id, String(fd.get('id'))));
  revalidatePath('/platform');
}

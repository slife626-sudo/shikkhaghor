'use server';

import { and, eq, lt, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { academicYears, institutions, invoices, paymentLines } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { getCurrentYear } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const page = (slug: string) => `${instBase(slug)}/admin/students/start`;
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

async function run(slug: string, fn: (p: Awaited<ReturnType<typeof permsFor>>) => Promise<string>) {
  const p = await permsFor(slug, ['admin']);
  let url = '';
  try {
    url = `${page(slug)}?ok=${await fn(p)}`;
  } catch (e) {
    url = `${page(slug)}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(url);
}

/** প্রাথমিক ডাটা এন্ট্রি মোড চালু/বন্ধ */
export async function setEntryMode(slug: string, on: boolean) {
  await run(slug, async (p) => {
    const json = JSON.stringify({ entryMode: on });
    await db.update(institutions).set({
      site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${json}::jsonb)`,
    }).where(eq(institutions.id, p.inst.id));
    return on ? 'entry-on' : 'entry-off';
  });
}

/** চলতি শিক্ষাবর্ষের নাম ও তারিখ ঠিক করা (যেমন ২০২৬ → ২০২৭) — শুধু মূল অ্যাডমিন */
export async function saveCurrentYear(slug: string, fd: FormData) {
  await run(slug, async (p) => {
    if (!p.owner) throw new UserError('শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান শিক্ষাবর্ষ বদলাতে পারেন');
    const y = await getCurrentYear(p.inst.id);
    if (!y) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
    const name = String(fd.get('name') ?? '').trim().slice(0, 40);
    const start = String(fd.get('start') ?? ''), end = String(fd.get('end') ?? '');
    if (!name) throw new UserError('শিক্ষাবর্ষের নাম দিন');
    if (!isDate(start) || !isDate(end) || end <= start) throw new UserError('শুরু ও শেষের তারিখ সঠিক নয়');
    const dup = await db.query.academicYears.findFirst({ where: and(eq(academicYears.institutionId, p.inst.id), eq(academicYears.name, name), ne(academicYears.id, y.id)) });
    if (dup) throw new UserError(`"${name}" নামে আরেকটা শিক্ষাবর্ষ আছে`);
    await db.update(academicYears).set({ name, startDate: start, endDate: end }).where(eq(academicYears.id, y.id));
    return 'year';
  });
}

/**
 * নির্দিষ্ট তারিখের আগের যেসব ইনভয়েসে এক টাকাও জমা হয়নি সেগুলো মোছা
 * (ডাটা এন্ট্রির সময় নিজে থেকে বসে যাওয়া ভর্তি ফি / বেতন)। টাকা জমা হওয়া বা রসিদ থাকা ইনভয়েস থাকে।
 */
export async function clearOldDues(slug: string, fd: FormData) {
  await run(slug, async (p) => {
    if (!p.owner) throw new UserError('শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান বকেয়া মুছতে পারেন');
    if (fd.get('confirm') !== 'on') throw new UserError('"আমি নিশ্চিত" টিক দিন');
    const before = String(fd.get('before') ?? '');
    if (!isDate(before)) throw new UserError('তারিখ সঠিক নয়');
    const gone = await db.delete(invoices).where(and(
      eq(invoices.institutionId, p.inst.id), eq(invoices.paid, 0), lt(invoices.dueDate, before),
      sql`not exists (select 1 from ${paymentLines} where ${paymentLines.invoiceId} = ${invoices.id})`,
    )).returning();
    return `cleared&n=${gone.length}`;
  });
}

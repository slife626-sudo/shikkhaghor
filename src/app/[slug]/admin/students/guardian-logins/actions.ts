'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { guardians } from '@/db/schema';
import { linkGuardianLogin } from '@/lib/guardian-login';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, passwordSchema, UserError } from '@/lib/users';

/** বাছাই করা অভিভাবকদের লগইন একসাথে চালু — সবার জন্য একটা অস্থায়ী পাসওয়ার্ড, প্রথম লগইনে নিজেরটা বানাবেন */
export async function enableGuardianLogins(slug: string, back: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/students/guardian-logins`;
  let url = back.startsWith(base) ? back : base;
  const add = (k: string, v: string) => { url += `${url.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}`; };
  try {
    const ids = fd.getAll('g').map(String).slice(0, 500);
    if (!ids.length) throw new UserError('অন্তত একজন অভিভাবক বাছাই করুন');
    const password = String(fd.get('password') ?? '');
    passwordSchema.parse(password);
    const gs = await db.select().from(guardians).where(and(eq(guardians.institutionId, inst.id), inArray(guardians.id, ids)));
    let ok = 0, fail = 0;
    for (const g of gs) {
      if (g.userId) continue;
      try { await linkGuardianLogin(g, password, inst.id); ok++; } catch { fail++; }
    }
    add('ok', String(ok));
    if (fail) add('fail', String(fail));
  } catch (e) {
    add('e', errorText(e));
  }
  revalidatePath(base);
  redirect(url);
}

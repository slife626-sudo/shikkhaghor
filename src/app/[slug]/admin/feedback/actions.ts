'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { feedback } from '@/db/schema-extra';
import { isFeedbackStatus } from '@/lib/feedback';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const backOf = (slug: string, back: string) => (back.startsWith(`${instBase(slug)}/admin/feedback`) ? back : `${instBase(slug)}/admin/feedback`);
const add = (u: string, k: string, v: string) => `${u}${u.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}`;

/** উত্তর লেখা (অভিভাবক পোর্টালে দেখায়) ও অবস্থা বদল */
export async function answerFeedback(slug: string, id: string, back: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  let url = backOf(slug, back);
  try {
    const reply = String(fd.get('reply') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
    const st = String(fd.get('status') ?? '');
    if (!isFeedbackStatus(st)) throw new UserError('অবস্থা বাছাই করুন');
    const set: Partial<typeof feedback.$inferInsert> = { status: st, updatedAt: new Date() };
    if (fd.has('reply')) Object.assign(set, reply ? { reply, repliedAt: new Date(), repliedBy: session.uid } : { reply: null, repliedAt: null, repliedBy: null });
    const r = await db.update(feedback).set(set).where(and(eq(feedback.id, id), eq(feedback.institutionId, inst.id))).returning();
    if (!r.length) throw new UserError('বার্তা পাওয়া যায়নি');
    url = add(url, 'ok', '1');
  } catch (e) {
    url = add(url, 'e', errorText(e));
  }
  revalidatePath(`${instBase(slug)}/admin/feedback`);
  redirect(`${url}#f-${id}`);
}

/** খোলা মাত্র "নতুন" → "দেখা হয়েছে" নয়; অ্যাডমিন নিজে বদলান। এখানে সব নতুনকে একসাথে দেখা হয়েছে করা */
export async function markAllSeen(slug: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await db.update(feedback).set({ status: 'seen', updatedAt: new Date() }).where(and(eq(feedback.institutionId, inst.id), eq(feedback.status, 'new')));
  revalidatePath(`${instBase(slug)}/admin/feedback`);
  redirect(`${instBase(slug)}/admin/feedback?ok=1`);
}

/** ওয়েবসাইটের যোগাযোগ পাতায় ফর্ম দেখাবে কি না */
export async function savePublicForm(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const json = JSON.stringify({ feedback: { publicForm: fd.get('publicForm') === 'on' } });
  await db.update(institutions).set({
    site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${json}::jsonb)`,
  }).where(eq(institutions.id, inst.id));
  revalidatePath(`${instBase(slug)}/contact`);
  revalidatePath(`${instBase(slug)}/admin/feedback`);
  redirect(`${instBase(slug)}/admin/feedback?ok=1`);
}

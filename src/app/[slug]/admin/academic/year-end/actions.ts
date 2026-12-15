'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { GRADUATE, type PAction } from '@/lib/promotion';
import { classesWithSections, runClosing, undoClosing, yearStudents } from '@/lib/promotion-server';
import { getCurrentYear } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const page = (slug: string) => `${instBase(slug)}/admin/academic/year-end`;
const ACTIONS: PAction[] = ['promote', 'retain', 'graduate', 'left'];

/** বর্ষ সমাপনী চালানো — শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান */
export async function closeYear(slug: string, fd: FormData) {
  const p = await permsFor(slug, ['admin']);
  let url = '';
  try {
    if (!p.owner) throw new UserError('বর্ষ সমাপনী শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান করতে পারেন (কনফিগারেশন → অনুমতি)');
    if (fd.get('confirm') !== 'on') throw new UserError('"আমি নিশ্চিত" টিক দিন');
    const cur = await getCurrentYear(p.inst.id);
    if (!cur) throw new UserError('চলতি শিক্ষাবর্ষ সেট করা নেই');
    const [cls, stu] = await Promise.all([classesWithSections(p.inst.id), yearStudents(p.inst.id, cur.id)]);
    const ids = new Set(cls.map((c) => c.id));
    const targets = new Map<string, string>();
    for (const c of cls) {
      const t = String(fd.get(`t_${c.id}`) ?? '');
      if (t === GRADUATE || ids.has(t)) targets.set(c.id, t);
    }
    // মেধাক্রম: ফাঁকা = নেই; ১–৯৯৯৯ পূর্ণসংখ্যা
    const merit = new Map<string, number | null>();
    for (const s of stu) {
      const raw = fd.get(`m_${s.id}`);
      if (raw == null) continue;
      const v = String(raw).trim().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
      if (!v) { merit.set(s.id, null); continue; }
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 9999) throw new UserError(`${s.name}: মেধাক্রম ১ থেকে ৯৯৯৯-এর মধ্যে পূর্ণসংখ্যা দিন`);
      merit.set(s.id, n);
    }
    const actions = new Map<string, PAction>();
    for (const s of stu) {
      const a = String(fd.get(`a_${s.id}`) ?? '') as PAction;
      // ফর্ম খোলার পর নতুন ভর্তি হলে তার ঘর নেই — সে উন্নীত হিসেবে ধরা হয়
      actions.set(s.id, ACTIONS.includes(a) ? a : 'promote');
    }
    for (const s of stu) if (!targets.has(s.classId)) throw new UserError('প্রতিটি শ্রেণির "পরের শ্রেণি" বাছাই করুন');
    const source = String(fd.get('src') ?? '');
    const r = await runClosing({
      institutionId: p.inst.id, userId: p.session.uid,
      yearName: String(fd.get('yearName') ?? ''), start: String(fd.get('start') ?? ''), end: String(fd.get('end') ?? ''),
      actions, targets, rollMode: fd.get('rollMode') === 'merit' ? 'merit' : 'old', source, merit, sessionFee: fd.get('sessionFee') === 'on',
    });
    url = `${page(slug)}?ok=done&n=${encodeURIComponent(r.name)}`;
  } catch (e) {
    url = `${page(slug)}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(url);
}

/** শেষ বর্ষ সমাপনী ফিরিয়ে নেওয়া */
export async function undoYear(slug: string, id: string, fd: FormData) {
  const p = await permsFor(slug, ['admin']);
  let url = '';
  try {
    if (!p.owner) throw new UserError('শুধু মূল অ্যাডমিন / প্রতিষ্ঠান প্রধান ফিরিয়ে নিতে পারেন');
    if (fd.get('confirm') !== 'on') throw new UserError('"আমি নিশ্চিত" টিক দিন');
    const kept = await undoClosing(p.inst.id, id);
    url = `${page(slug)}?ok=undone&k=${kept}`;
  } catch (e) {
    url = `${page(slug)}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(url);
}

'use server';

import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db, withTx } from '@/db';
import { exams, subjects } from '@/db/schema';
import { qbQuestions, qpItems, qpPapers, type PaperStatus } from '@/db/schema-questions';
import { instBase } from '@/lib/paths';
import { defaultSections, isKind, KINDS, num, parseQuestion, type QKind, type QSection } from '@/lib/qpaper';
import { allowedSubjects, assertSubject, canSee, editablePaper } from '@/lib/qpaper-server';
import { requireMember, type Ctx } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const base = (slug: string) => `${instBase(slug)}/admin/questions`;
const safe = (slug: string, back: string) => (back.startsWith(base(slug)) ? back : base(slug));
const withMsg = (url: string, k: 'ok' | 'e', v: string) => `${url.split('#')[0]}${url.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}${url.includes('#') ? '#' + url.split('#')[1] : ''}`;

async function run(slug: string, back: string, fn: (ctx: Ctx) => Promise<string | void>) {
  const ctx = await requireMember(slug, ['admin', 'teacher']);
  let url: string;
  try {
    const r = await fn(ctx);
    url = r && r.startsWith('/') ? r : withMsg(safe(slug, back), 'ok', r || 'saved');
  } catch (e) {
    url = withMsg(safe(slug, back), 'e', errorText(e));
  }
  revalidatePath(base(slug));
  redirect(url);
}

const str = (fd: FormData, k: string, n = 200) => String(fd.get(k) ?? '').trim().slice(0, n);
const touch = (id: string) => db.update(qpPapers).set({ updatedAt: new Date() }).where(eq(qpPapers.id, id));

/* ---------------- প্রশ্নব্যাংক ---------------- */

/** ব্যাংকে প্রশ্ন যোগ / সম্পাদনা */
export async function saveQuestion(slug: string, back: string, fd: FormData) {
  await run(slug, back, async (ctx) => {
    const kind = str(fd, 'kind');
    if (!isKind(kind)) throw new UserError('প্রশ্নের ধরন বাছাই করুন');
    const subjectId = str(fd, 'subjectId', 60);
    const allowed = await allowedSubjects(ctx);
    assertSubject(allowed, subjectId);
    const [sub] = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.institutionId, ctx.inst.id)));
    if (!sub) throw new UserError('বিষয় বাছাই করুন');
    const q = parseQuestion(kind, (k) => fd.get(k));
    if ('error' in q) throw new UserError(q.error);
    const chapter = str(fd, 'chapter', 120) || null;
    const id = str(fd, 'id', 60);
    if (id) {
      const [old] = await db.select().from(qbQuestions).where(and(eq(qbQuestions.id, id), eq(qbQuestions.institutionId, ctx.inst.id)));
      if (!old) throw new UserError('প্রশ্ন পাওয়া যায়নি');
      assertSubject(allowed, old.subjectId);
      await db.update(qbQuestions).set({ kind, body: q.body, marks: q.marks, chapter, subjectId, classId: sub.classId, updatedAt: new Date() }).where(eq(qbQuestions.id, id));
      return 'updated';
    }
    await db.insert(qbQuestions).values({ institutionId: ctx.inst.id, classId: sub.classId, subjectId, kind, body: q.body, marks: q.marks, chapter, createdBy: ctx.session.uid });
    return 'added';
  });
}

export async function deleteQuestion(slug: string, back: string, id: string) {
  await run(slug, back, async (ctx) => {
    const [old] = await db.select().from(qbQuestions).where(and(eq(qbQuestions.id, id), eq(qbQuestions.institutionId, ctx.inst.id)));
    if (!old) throw new UserError('প্রশ্ন পাওয়া যায়নি');
    assertSubject(await allowedSubjects(ctx), old.subjectId);
    if (ctx.role !== 'admin' && old.createdBy !== ctx.session.uid) throw new UserError('অন্যের লেখা প্রশ্ন শুধু অ্যাডমিন মুছতে পারেন');
    // প্রশ্নপত্রে যোগ হওয়া কপি থেকে যায় (ছাপ), শুধু ব্যাংক থেকে মোছে
    await db.delete(qbQuestions).where(eq(qbQuestions.id, id));
    return 'deleted';
  });
}

/* ---------------- প্রশ্নপত্র ---------------- */

export async function createPaper(slug: string, fd: FormData) {
  await run(slug, base(slug), async (ctx) => {
    const subjectId = str(fd, 'subjectId', 60);
    assertSubject(await allowedSubjects(ctx), subjectId);
    const [sub] = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.institutionId, ctx.inst.id)));
    if (!sub) throw new UserError('বিষয় বাছাই করুন');
    const examId = str(fd, 'examId', 60);
    const [ex] = examId ? await db.select().from(exams).where(and(eq(exams.id, examId), eq(exams.institutionId, ctx.inst.id))) : [];
    const title = str(fd, 'title', 150) || ex?.name || 'পরীক্ষা';
    const [p] = await db.insert(qpPapers).values({
      institutionId: ctx.inst.id, classId: sub.classId, subjectId, examId: ex?.id ?? null, title,
      fullMarks: num(fd.get('fullMarks'), sub.fullMarks) || sub.fullMarks, duration: str(fd, 'duration', 60) || null,
      sections: defaultSections(), sets: 1, seed: Math.floor(Math.random() * 1e9), createdBy: ctx.session.uid,
    }).returning();
    return `${base(slug)}/${p.id}?ok=created`;
  });
}

/** শিরোনাম, পূর্ণমান, সময়, নির্দেশনা, সেট */
export async function savePaperHead(slug: string, id: string, fd: FormData) {
  await run(slug, `${base(slug)}/${id}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const sets = Math.min(4, Math.max(1, num(fd.get('sets'), 1)));
    const fullMarks = num(fd.get('fullMarks'), p.fullMarks);
    if (fullMarks <= 0 || fullMarks > 1000) throw new UserError('পূর্ণমান সঠিক নয়');
    const examId = str(fd, 'examId', 60);
    const [ex] = examId ? await db.select({ id: exams.id }).from(exams).where(and(eq(exams.id, examId), eq(exams.institutionId, ctx.inst.id))) : [];
    await db.update(qpPapers).set({
      title: str(fd, 'title', 150) || p.title, fullMarks, duration: str(fd, 'duration', 60) || null,
      instructions: str(fd, 'instructions', 1500) || null, sets, shuffleOptions: fd.get('shuffleOptions') === 'on',
      examId: ex?.id ?? null, updatedAt: new Date(),
    }).where(eq(qpPapers.id, p.id));
    return 'head';
  });
}

/** বিভাগ: শিরোনাম, নির্দেশনা, "যেকোনো N টি", নতুন বিভাগ যোগ, খালি বিভাগ মোছা */
export async function saveSections(slug: string, id: string, fd: FormData) {
  await run(slug, `${base(slug)}/${id}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const items = await db.select({ s: qpItems.sectionId }).from(qpItems).where(eq(qpItems.paperId, p.id));
    const used = new Set(items.map((i) => i.s));
    const remove = new Set([fd.getAll('remove')].flat().map(String));
    const next: QSection[] = [];
    for (const s of p.sections) {
      if (remove.has(s.id)) {
        if (used.has(s.id)) throw new UserError(`"${s.title}" বিভাগে প্রশ্ন আছে — আগে প্রশ্নগুলো সরান`);
        continue;
      }
      const ans = num(fd.get(`ans_${s.id}`), 0);
      next.push({ ...s, title: str(fd, `title_${s.id}`, 150) || s.title, note: str(fd, `note_${s.id}`, 200) || undefined, answer: ans > 0 ? Math.floor(ans) : undefined });
    }
    const addKind = str(fd, 'addKind');
    if (isKind(addKind)) {
      if (next.length >= 8) throw new UserError('সর্বোচ্চ ৮টি বিভাগ');
      const label = KINDS.find((k) => k.key === addKind)!.label;
      const letters = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ'];
      next.push({ id: `${addKind}-${Date.now().toString(36)}`, kind: addKind as QKind, title: `${letters[next.length]}-বিভাগ: ${label}` });
    }
    await db.update(qpPapers).set({ sections: next, updatedAt: new Date() }).where(eq(qpPapers.id, p.id));
    return 'sections';
  });
}

async function nextSort(paperId: string, sectionId: string) {
  const [r] = await db.select({ m: sql<number>`coalesce(max(${qpItems.sort}), 0)`.mapWith(Number) }).from(qpItems)
    .where(and(eq(qpItems.paperId, paperId), eq(qpItems.sectionId, sectionId)));
  return r.m + 1;
}

/** ব্যাংক থেকে বাছাই করা প্রশ্ন বিভাগে যোগ */
export async function addFromBank(slug: string, id: string, sectionId: string, fd: FormData) {
  await run(slug, `${base(slug)}/${id}#s-${sectionId}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const sec = p.sections.find((s) => s.id === sectionId);
    if (!sec) throw new UserError('বিভাগ পাওয়া যায়নি');
    const ids = [fd.getAll('q')].flat().map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
    if (!ids.length) throw new UserError('যোগ করার প্রশ্নে টিক দিন');
    const qs = await db.select().from(qbQuestions).where(and(eq(qbQuestions.institutionId, ctx.inst.id), eq(qbQuestions.subjectId, p.subjectId), eq(qbQuestions.kind, sec.kind), inArray(qbQuestions.id, ids)));
    const have = new Set((await db.select({ q: qbQuestions.id }).from(qpItems).innerJoin(qbQuestions, eq(qbQuestions.id, qpItems.questionId)).where(eq(qpItems.paperId, p.id))).map((r) => r.q));
    let sort = await nextSort(p.id, sec.id);
    const rows = ids.map((x) => qs.find((q) => q.id === x)).filter((q): q is NonNullable<typeof q> => Boolean(q) && !have.has(q!.id))
      .map((q) => ({ paperId: p.id, sectionId: sec.id, questionId: q.id, kind: q.kind, body: q.body, marks: q.marks, sort: sort++ }));
    if (rows.length) await db.insert(qpItems).values(rows);
    await touch(p.id);
    return `added-${rows.length}`;
  });
}

/** প্রশ্নপত্রে সরাসরি নতুন প্রশ্ন লেখা — ব্যাংকেও জমা হয় */
export async function addNew(slug: string, id: string, sectionId: string, fd: FormData) {
  await run(slug, `${base(slug)}/${id}?add=${sectionId}#s-${sectionId}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const sec = p.sections.find((s) => s.id === sectionId);
    if (!sec) throw new UserError('বিভাগ পাওয়া যায়নি');
    const q = parseQuestion(sec.kind, (k) => fd.get(k));
    if ('error' in q) throw new UserError(q.error);
    const chapter = str(fd, 'chapter', 120) || null;
    await withTx(async (tx) => {
      const [bq] = await tx.insert(qbQuestions).values({ institutionId: ctx.inst.id, classId: p.classId, subjectId: p.subjectId, kind: sec.kind, body: q.body, marks: q.marks, chapter, createdBy: ctx.session.uid }).returning();
      const [r] = await tx.select({ m: sql<number>`coalesce(max(${qpItems.sort}), 0)`.mapWith(Number) }).from(qpItems).where(and(eq(qpItems.paperId, p.id), eq(qpItems.sectionId, sec.id)));
      await tx.insert(qpItems).values({ paperId: p.id, sectionId: sec.id, questionId: bq.id, kind: sec.kind, body: q.body, marks: q.marks, sort: r.m + 1 });
      await tx.update(qpPapers).set({ updatedAt: new Date() }).where(eq(qpPapers.id, p.id));
    });
    return `${base(slug)}/${id}?ok=added-1#s-${sectionId}`;
  });
}

/** প্রশ্নপত্রের একটা প্রশ্ন সম্পাদনা (চাইলে ব্যাংকেও) */
export async function editItem(slug: string, id: string, itemId: string, fd: FormData) {
  await run(slug, `${base(slug)}/${id}?edit=${itemId}#i-${itemId}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const [it] = await db.select().from(qpItems).where(and(eq(qpItems.id, itemId), eq(qpItems.paperId, p.id)));
    if (!it) throw new UserError('প্রশ্ন পাওয়া যায়নি');
    const q = parseQuestion(it.kind, (k) => fd.get(k));
    if ('error' in q) throw new UserError(q.error);
    await db.update(qpItems).set({ body: q.body, marks: q.marks }).where(eq(qpItems.id, it.id));
    if (fd.get('alsoBank') === 'on' && it.questionId) {
      await db.update(qbQuestions).set({ body: q.body, marks: q.marks, updatedAt: new Date() })
        .where(and(eq(qbQuestions.id, it.questionId), eq(qbQuestions.institutionId, ctx.inst.id)));
    }
    await touch(p.id);
    return `${base(slug)}/${id}?ok=item#i-${itemId}`;
  });
}

/** ওপরে / নিচে / সরান */
export async function moveItem(slug: string, id: string, itemId: string, dir: 'up' | 'down' | 'remove') {
  await run(slug, `${base(slug)}/${id}#i-${itemId}`, async (ctx) => {
    const p = await editablePaper(ctx, id);
    const [it] = await db.select().from(qpItems).where(and(eq(qpItems.id, itemId), eq(qpItems.paperId, p.id)));
    if (!it) throw new UserError('প্রশ্ন পাওয়া যায়নি');
    if (dir === 'remove') {
      await db.delete(qpItems).where(eq(qpItems.id, it.id));
      await touch(p.id);
      return `${base(slug)}/${id}?ok=removed#s-${it.sectionId}`;
    }
    const list = await db.select({ id: qpItems.id }).from(qpItems).where(and(eq(qpItems.paperId, p.id), eq(qpItems.sectionId, it.sectionId))).orderBy(asc(qpItems.sort));
    const i = list.findIndex((x) => x.id === it.id);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return `${base(slug)}/${id}#i-${itemId}`;
    [list[i], list[j]] = [list[j], list[i]];
    await withTx(async (tx) => {
      for (let k = 0; k < list.length; k++) await tx.update(qpItems).set({ sort: k + 1 }).where(eq(qpItems.id, list[k].id));
    });
    await touch(p.id);
    return `${base(slug)}/${id}#i-${itemId}`;
  });
}

/**
 * অবস্থা বদল — শিক্ষক: খসড়া ⇄ জমা; অ্যাডমিন: চূড়ান্ত (লক), লক খোলা, ফেরত পাঠানো।
 */
export async function setPaperStatus(slug: string, id: string, to: PaperStatus) {
  await run(slug, `${base(slug)}/${id}`, async (ctx) => {
    const [p] = await db.select().from(qpPapers).where(and(eq(qpPapers.id, id), eq(qpPapers.institutionId, ctx.inst.id)));
    if (!p || !canSee(ctx, p)) throw new UserError('প্রশ্নপত্র পাওয়া যায়নি');
    const admin = ctx.role === 'admin';
    const ok = admin ? p.status !== to : (p.createdBy === ctx.session.uid && ((p.status === 'draft' && to === 'submitted') || (p.status === 'submitted' && to === 'draft')));
    if (!ok) throw new UserError('এই কাজের অনুমতি নেই');
    if (to === 'submitted' || to === 'final') {
      const n = await db.select({ id: qpItems.id }).from(qpItems).where(eq(qpItems.paperId, p.id)).limit(1);
      if (!n.length) throw new UserError('প্রশ্নপত্রে এখনো কোনো প্রশ্ন নেই');
    }
    await db.update(qpPapers).set({
      status: to, updatedAt: new Date(),
      finalizedBy: to === 'final' ? ctx.session.uid : null, finalizedAt: to === 'final' ? new Date() : null,
    }).where(eq(qpPapers.id, p.id));
    return `status-${to}`;
  });
}

export async function deletePaper(slug: string, id: string) {
  await run(slug, `${base(slug)}/${id}`, async (ctx) => {
    const [p] = await db.select().from(qpPapers).where(and(eq(qpPapers.id, id), eq(qpPapers.institutionId, ctx.inst.id)));
    if (!p || !canSee(ctx, p)) throw new UserError('প্রশ্নপত্র পাওয়া যায়নি');
    if (p.status === 'final') throw new UserError('চূড়ান্ত প্রশ্নপত্র মোছা যায় না — আগে লক খুলুন');
    if (ctx.role !== 'admin' && p.status !== 'draft') throw new UserError('জমা দেওয়া প্রশ্নপত্র মুছতে আগে ফিরিয়ে নিন');
    await db.delete(qpPapers).where(eq(qpPapers.id, p.id));
    return `${base(slug)}?ok=deleted`;
  });
}

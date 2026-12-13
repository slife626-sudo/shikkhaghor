import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { addressText, csvCell, ORPHAN, REVIEW, type ReviewKey } from '@/lib/admission';
import { todayBD } from '@/lib/format';
import { memberOrNull } from '@/lib/tenant';

/** লম্বা নম্বর (মোবাইল, NID) Excel যেন সংখ্যা বানিয়ে না ফেলে — সামনে ট্যাব */
const txt = (v?: string) => (v ? '\t' + v : '');
const ST = { new: 'নতুন', admitted: 'ভর্তি সম্পন্ন', rejected: 'বাতিল' } as const;

/** অনলাইন ভর্তির আবেদন CSV — তালিকার পাতার একই ছাঁকনি (?st, c, r, q) */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await memberOrNull(slug, ['admin']);
  if (!ctx) return new Response('অনুমতি নেই', { status: 403 });
  const u = new URL(req.url).searchParams;
  const T = admissionApplications;
  const where: SQL[] = [eq(T.institutionId, ctx.inst.id)];
  const st = u.get('st');
  if (st === 'new' || st === 'admitted' || st === 'rejected') where.push(eq(T.status, st));
  const c = u.get('c');
  if (c && /^[0-9a-f-]{36}$/.test(c)) where.push(eq(T.classId, c));
  const r = u.get('r');
  const rv = r === 'pending' ? '' : r && r in REVIEW ? r : null;
  if (rv !== null) where.push(sql`coalesce(${T.data}->>'review', '') = ${rv}`);
  const q = (u.get('q') ?? '').trim().slice(0, 60);
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
    where.push(or(ilike(T.studentName, like), ilike(T.appNo, like), ilike(T.phone, like), ilike(T.guardianName, like))!);
  }
  const [apps, cls] = await Promise.all([
    db.select().from(T).where(and(...where)).orderBy(desc(T.createdAt)).limit(5000),
    db.select({ id: classes.id, name: classes.name }).from(classes).where(eq(classes.institutionId, ctx.inst.id)),
  ]);
  const cname = new Map(cls.map((x) => [x.id, x.name]));
  const head = ['আবেদন নম্বর', 'তারিখ', 'অবস্থা', 'যাচাই', 'রোল', 'নম্বর', 'নাম', 'Name', 'জন্ম তারিখ', 'লিঙ্গ', 'রক্ত', 'জন্ম নিবন্ধন', 'শ্রেণি', 'শাখা', 'আবাসিক', 'ইয়াতীম',
    'পিতা', 'পিতার মোবাইল', 'পিতার পেশা', 'মাসিক আয়', 'পিতার NID', 'মাতা', 'মাতার মোবাইল', 'অভিভাবক', 'এসএমএস নম্বর', 'স্থায়ী ঠিকানা', 'বিভাগ', 'বর্তমান ঠিকানা', 'পূর্ববর্তী প্রতিষ্ঠান', 'ছবি'];
  const rows = apps.map((a) => {
    const d = a.data;
    return [a.appNo, a.createdAt.toISOString().slice(0, 10), ST[a.status], REVIEW[(d.review ?? '') as ReviewKey] ?? '', d.roll, d.marks, a.studentName, d.nameEn, d.dob,
      d.gender === 'female' ? 'ছাত্রী' : d.gender ? 'ছাত্র' : '', d.blood, txt(d.birthReg), cname.get(a.classId), d.branch, d.residence, ORPHAN[(d.orphan ?? 'no') as keyof typeof ORPHAN],
      d.fatherBn, txt(d.fatherMobile), d.fatherJob, d.fatherIncome, txt(d.fatherNid), d.motherBn, txt(d.motherMobile), a.guardianName, txt(a.phone),
      d.form === 'v2' ? addressText(d, 'per') : d.address, d.perDivision, d.preSame === 'yes' ? 'স্থায়ী ঠিকানার মতোই' : addressText(d, 'pre'), d.prevInst ?? d.prevSchool, d.photoUrl];
  });
  const name = `admissions-${todayBD()}.csv`;
  return new Response('﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'private, no-store',
    },
  });
}

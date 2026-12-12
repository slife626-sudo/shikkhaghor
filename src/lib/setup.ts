import 'server-only';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { withTx } from '@/db';
import { academicYears, classes, institutions, memberships, sections, subjects, users } from '@/db/schema';
import { ALIA_CLASSES } from './alia';
import type { InstitutionType } from './terms';

/** নতুন প্রতিষ্ঠান খুললে ধরন অনুযায়ী শুরুর শ্রেণি, শাখা, বিষয় ও ফি */
type Tpl = { admission: number; classes: [string, string[], number, string[]?][]; subjects: string[] };
/** শ্রেণির ৪র্থ ঘরে নিজস্ব বিষয় থাকলে সেগুলো, নইলে সাধারণ subjects */
export const TEMPLATES: Record<InstitutionType, Tpl> = {
  school: {
    admission: 1500,
    classes: [['৬ষ্ঠ শ্রেণি', ['ক'], 800], ['৭ম শ্রেণি', ['ক'], 800], ['৮ম শ্রেণি', ['ক'], 800], ['৯ম শ্রেণি', ['ক'], 1000], ['১০ম শ্রেণি', ['ক'], 1000]],
    subjects: ['বাংলা', 'ইংরেজি', 'গণিত', 'বিজ্ঞান', 'বাংলাদেশ ও বিশ্বপরিচয়', 'ধর্ম ও নৈতিক শিক্ষা'],
  },
  college: {
    admission: 2000,
    classes: [['একাদশ — বিজ্ঞান', ['ক'], 1200], ['দ্বাদশ — বিজ্ঞান', ['ক'], 1200]],
    subjects: ['বাংলা', 'ইংরেজি', 'পদার্থবিজ্ঞান', 'রসায়ন', 'উচ্চতর গণিত'],
  },
  alia: {
    admission: 1000,
    // শিশু শ্রেণি থেকে কামিল ২য় বর্ষ + হিফজ বিভাগ, প্রতিটির নিজস্ব বিষয়
    classes: ALIA_CLASSES.map(([name, subs, fee]): [string, string[], number, string[]] => [name, ['ক'], fee, subs]),
    subjects: [],
  },
  qawmi: {
    admission: 500,
    classes: [['নূরানী', ['ক'], 300], ['নাজেরা', ['ক'], 400], ['হিফজ', ['ক'], 800]],
    subjects: ['কুরআন', 'তাজবিদ', 'আরবি', 'ফিকহ'],
  },
  coaching: {
    admission: 500,
    classes: [['এসএসসি ব্যাচ', ['সকাল', 'বিকাল'], 1500], ['এইচএসসি ব্যাচ', ['সকাল'], 2000]],
    subjects: ['গণিত', 'পদার্থবিজ্ঞান', 'রসায়ন', 'ইংরেজি'],
  },
};

export const RESERVED_SLUGS = new Set(['login', 'logout', 'platform', 'api', 'f', 'admin', 'www', 'app', '_next', 'static']);

export async function createInstitution(o: {
  slug: string; name: string; type: InstitutionType; address?: string; phone?: string; headName?: string;
  adminName: string; adminPhone: string; adminPassword: string; year: number;
}) {
  if (RESERVED_SLUGS.has(o.slug)) throw new Error('এই ওয়েব ঠিকানা ব্যবহার করা যাবে না');
  const tpl = TEMPLATES[o.type];

  const hash = await bcrypt.hash(o.adminPassword, 10);

  // সব একসাথে একটা ট্রানজ্যাকশনে — মাঝপথে কিছু ব্যর্থ হলে আধা-তৈরি প্রতিষ্ঠান থেকে যায় না,
  // আর কয়েকটা বড় কোয়েরিতে সারে বলে দ্রুত হয়
  return withTx(async (tx) => {
    const [inst] = await tx.insert(institutions).values({
      slug: o.slug, name: o.name, type: o.type, address: o.address, phone: o.phone, headName: o.headName,
      established: o.year, status: 'trial',
      site: { heroTitle: 'জ্ঞান, নৈতিকতা ও আধুনিকতার সমন্বয়ে আগামীর নাগরিক গড়ি', admissionOpen: true, showResults: true, color: '#1240e0' },
    }).returning();

    await tx.insert(academicYears).values({
      institutionId: inst.id, name: String(o.year), startDate: `${o.year}-01-01`, endDate: `${o.year}-12-31`, isCurrent: true,
    });

    const cls = await tx.insert(classes).values(tpl.classes.map(([name, , fee], i) => ({
      institutionId: inst.id, name, sortOrder: i, monthlyFee: fee, admissionFee: tpl.admission,
    }))).returning();
    const byOrder = new Map(cls.map((c) => [c.sortOrder, c.id]));
    await tx.insert(sections).values(tpl.classes.flatMap(([, secs], i) =>
      secs.map((s) => ({ institutionId: inst.id, classId: byOrder.get(i)!, name: s }))));
    await tx.insert(subjects).values(tpl.classes.flatMap(([, , , own], i) =>
      (own ?? tpl.subjects).map((s, j) => ({ institutionId: inst.id, classId: byOrder.get(i)!, name: s, sortOrder: j }))));

    // অ্যাডমিন: একই ফোনে আগে অ্যাকাউন্ট থাকলে সেটাতেই নতুন প্রতিষ্ঠানের সদস্যপদ যোগ হয়
    let [user] = await tx.select().from(users).where(eq(users.phone, o.adminPhone)).limit(1);
    if (!user) {
      [user] = await tx.insert(users).values({
        name: o.adminName, phone: o.adminPhone, passwordHash: hash, mustChangePassword: true,
      }).returning();
    }
    await tx.insert(memberships).values({ userId: user.id, institutionId: inst.id, role: 'admin', designation: 'অ্যাডমিন' }).onConflictDoNothing();
    return inst;
  });
}

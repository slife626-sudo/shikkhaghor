import 'server-only';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { academicYears, classes, institutions, memberships, sections, subjects, users } from '@/db/schema';
import type { InstitutionType } from './terms';

/** নতুন প্রতিষ্ঠান খুললে ধরন অনুযায়ী শুরুর শ্রেণি, শাখা, বিষয় ও ফি */
export const TEMPLATES: Record<InstitutionType, { admission: number; classes: [string, string[], number][]; subjects: string[] }> = {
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
    classes: [['ইবতেদায়ি ৫ম', ['ক'], 400], ['দাখিল ৬ষ্ঠ', ['ক'], 500], ['দাখিল ৭ম', ['ক'], 500], ['দাখিল ৮ম', ['ক'], 600], ['দাখিল ৯ম', ['ক'], 700]],
    subjects: ['কুরআন মাজিদ ও তাজবিদ', 'আকাইদ ও ফিকহ', 'আরবি প্রথম পত্র', 'বাংলা', 'ইংরেজি', 'গণিত'],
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

  const [inst] = await db.insert(institutions).values({
    slug: o.slug, name: o.name, type: o.type, address: o.address, phone: o.phone, headName: o.headName,
    established: o.year, status: 'trial',
    site: { heroTitle: 'জ্ঞান, নৈতিকতা ও আধুনিকতার সমন্বয়ে আগামীর নাগরিক গড়ি', admissionOpen: true, showResults: true, color: '#1240e0' },
  }).returning();

  await db.insert(academicYears).values({
    institutionId: inst.id, name: String(o.year), startDate: `${o.year}-01-01`, endDate: `${o.year}-12-31`, isCurrent: true,
  });

  for (const [i, [name, secs, fee]] of tpl.classes.entries()) {
    const [c] = await db.insert(classes).values({
      institutionId: inst.id, name, sortOrder: i, monthlyFee: fee, admissionFee: tpl.admission,
    }).returning();
    await db.insert(sections).values(secs.map((s) => ({ institutionId: inst.id, classId: c.id, name: s })));
    await db.insert(subjects).values(tpl.subjects.map((s, j) => ({ institutionId: inst.id, classId: c.id, name: s, sortOrder: j })));
  }

  // অ্যাডমিন: একই ফোনে আগে অ্যাকাউন্ট থাকলে সেটাতেই নতুন প্রতিষ্ঠানের সদস্যপদ যোগ হয়
  let user = await db.query.users.findFirst({ where: eq(users.phone, o.adminPhone) });
  if (!user) {
    [user] = await db.insert(users).values({
      name: o.adminName, phone: o.adminPhone, passwordHash: await bcrypt.hash(o.adminPassword, 10), mustChangePassword: true,
    }).returning();
  }
  await db.insert(memberships).values({ userId: user.id, institutionId: inst.id, role: 'admin', designation: 'অ্যাডমিন' }).onConflictDoNothing();
  return inst;
}

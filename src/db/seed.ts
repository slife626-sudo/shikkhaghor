/**
 * প্রথমবার চালান: npm run db:seed
 * - প্ল্যাটফর্ম অ্যাডমিন তৈরি করে (SEED_ADMIN_* থেকে)
 * - "demo-model-school" নামে একটা ডেমো স্কুল, তার অ্যাডমিন ও কয়েকজন শিক্ষার্থী
 * আবার চালালে যা আছে তা রেখে দেয়।
 */
import { config } from 'dotenv';
config({ path: '.env.local' });
config();

async function main() {
  // env লোড হওয়ার পরে import — না হলে DATABASE_URL পাওয়া যায় না
  const { default: bcrypt } = await import('bcryptjs');
  const { eq } = await import('drizzle-orm');
  const { neon } = await import('@neondatabase/serverless');
  const { drizzle } = await import('drizzle-orm/neon-http');
  const schema = await import('./schema');
  const db = drizzle(neon(process.env.DATABASE_URL!), { schema });
  const { users, institutions, academicYears, classes, sections, guardians, students, invoices, notices } = schema;

  const phone = process.env.SEED_ADMIN_PHONE ?? '01700000000';
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password || password.length < 8) throw new Error('SEED_ADMIN_PASSWORD (কমপক্ষে ৮ অক্ষর) দিন');

  let admin = await db.query.users.findFirst({ where: eq(users.phone, phone) });
  if (!admin) {
    [admin] = await db.insert(users).values({
      name: process.env.SEED_ADMIN_NAME ?? 'প্ল্যাটফর্ম অ্যাডমিন', phone,
      passwordHash: await bcrypt.hash(password, 10), isPlatformAdmin: true,
    }).returning();
    console.log('✓ প্ল্যাটফর্ম অ্যাডমিন:', phone);
  }

  const slug = 'demo-model-school';
  if (await db.query.institutions.findFirst({ where: eq(institutions.slug, slug) })) {
    console.log('ডেমো স্কুল আগে থেকেই আছে — কিছু বদলানো হয়নি।');
    return;
  }

  // setup.ts 'server-only' ইমপোর্ট করে, তাই এখানে একই কাজ সরাসরি
  const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).slice(0, 4);
  const [inst] = await db.insert(institutions).values({
    slug, name: 'ডেমো মডেল স্কুল', nameEn: 'Demo Model School', type: 'school', status: 'active',
    address: 'কান্দিরপাড়, কুমিল্লা', phone: '01711555010', headName: 'মোহাম্মদ আবদুল করিম', established: 1998,
    site: {
      heroTitle: 'জ্ঞান, নৈতিকতা ও আধুনিকতার সমন্বয়ে আগামীর নাগরিক গড়ি',
      heroSubtitle: 'নিয়মিত পাঠদান, স্বচ্ছ মূল্যায়ন এবং অভিভাবকের সাথে প্রতিদিনের যোগাযোগ।',
      headMessage: 'প্রিয় অভিভাবক ও শিক্ষার্থীবৃন্দ, আমাদের প্রতিষ্ঠান প্রতিটি শিক্ষার্থীর মেধা ও চরিত্র গঠনে নিবেদিত।',
      color: '#1240e0', admissionOpen: true, showResults: true,
    },
  }).returning();
  const [yr] = await db.insert(academicYears).values({
    institutionId: inst.id, name: year, startDate: `${year}-01-01`, endDate: `${year}-12-31`, isCurrent: true,
  }).returning();

  const plan: [string, number][] = [['৬ষ্ঠ শ্রেণি', 800], ['৭ম শ্রেণি', 800], ['৮ম শ্রেণি', 800], ['৯ম শ্রেণি', 1000], ['১০ম শ্রেণি', 1000]];
  const subjectNames = ['বাংলা', 'ইংরেজি', 'গণিত', 'বিজ্ঞান', 'বাংলাদেশ ও বিশ্বপরিচয়', 'ধর্ম ও নৈতিক শিক্ষা'];
  const names = ['আরিফ হোসেন', 'নুসরাত জাহান', 'তানভীর আহমেদ', 'সুমাইয়া আক্তার', 'ফাহিম রহমান', 'তাসনিম ইসলাম'];

  for (const [i, [name, fee]] of plan.entries()) {
    const [c] = await db.insert(classes).values({ institutionId: inst.id, name, sortOrder: i, monthlyFee: fee, admissionFee: 1500 }).returning();
    const [sec] = await db.insert(sections).values({ institutionId: inst.id, classId: c.id, name: 'ক' }).returning();
    await db.insert(schema.subjects).values(subjectNames.map((n, j) => ({ institutionId: inst.id, classId: c.id, name: n, sortOrder: j })));
    for (let k = 0; k < 3; k++) {
      const [g] = await db.insert(guardians).values({
        institutionId: inst.id, name: 'মো. অভিভাবক ' + (i * 3 + k + 1), phone: `0171155${String(5100 + i * 3 + k).padStart(4, '0')}`,
      }).returning();
      const [s] = await db.insert(students).values({
        institutionId: inst.id, yearId: yr.id, classId: c.id, sectionId: sec.id, guardianId: g.id,
        code: `${year.slice(-2)}${String(i + 1).padStart(2, '0')}1${String(k + 1).padStart(3, '0')}`, roll: k + 1,
        name: names[(i + k) % names.length], gender: (i + k) % 2 ? 'female' : 'male',
      }).returning();
      await db.insert(invoices).values({
        institutionId: inst.id, studentId: s.id, kind: 'admission', ref: `admission-${year}`, label: 'ভর্তি / সেশন ফি', amount: 1500, dueDate: `${year}-01-10`,
      });
    }
  }

  const [schoolAdmin] = await db.insert(users).values({
    name: 'মোহাম্মদ আবদুল করিম', phone: '01711555011', passwordHash: await bcrypt.hash(password, 10),
  }).onConflictDoNothing().returning();
  if (schoolAdmin) {
    await db.insert(schema.memberships).values({ userId: schoolAdmin.id, institutionId: inst.id, role: 'admin', designation: 'প্রধান শিক্ষক' });
  }
  await db.insert(notices).values({
    institutionId: inst.id, title: 'নতুন শিক্ষাবর্ষে ভর্তি বিজ্ঞপ্তি', body: 'সকল শ্রেণিতে সীমিত আসনে ভর্তি চলছে।', audience: 'all', isPublic: true,
  });
  console.log(`✓ ডেমো স্কুল: /${slug} — স্কুল অ্যাডমিন লগইন 01711555011 (পাসওয়ার্ড SEED_ADMIN_PASSWORD-এর মতোই)`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });

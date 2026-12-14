/**
 * ভর্তির আবেদন — ঘরের তালিকা, যাচাই ও দেখানোর সহায়ক।
 * ডেটাবেস বা সার্ভার নেই, তাই ফর্ম (ব্রাউজার) আর সার্ভার দুজনেই ব্যবহার করে,
 * আর আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-admission.ts
 *
 * আবেদনের সব বাড়তি তথ্য admission_applications.data (jsonb)-তে থাকে — তাই ডেটাবেস আপডেট লাগে না।
 */

/** বিভাগ → জেলা (৮ বিভাগ, ৬৪ জেলা) */
export const DIVISIONS: Record<string, string[]> = {
  'ঢাকা': ['ঢাকা', 'গাজীপুর', 'নারায়ণগঞ্জ', 'নরসিংদী', 'মানিকগঞ্জ', 'মুন্সিগঞ্জ', 'টাঙ্গাইল', 'কিশোরগঞ্জ', 'ফরিদপুর', 'গোপালগঞ্জ', 'মাদারীপুর', 'রাজবাড়ী', 'শরীয়তপুর'],
  'চট্টগ্রাম': ['চট্টগ্রাম', 'কক্সবাজার', 'কুমিল্লা', 'ব্রাহ্মণবাড়িয়া', 'চাঁদপুর', 'নোয়াখালী', 'ফেনী', 'লক্ষ্মীপুর', 'খাগড়াছড়ি', 'রাঙ্গামাটি', 'বান্দরবান'],
  'রাজশাহী': ['রাজশাহী', 'চাঁপাইনবাবগঞ্জ', 'নওগাঁ', 'নাটোর', 'পাবনা', 'সিরাজগঞ্জ', 'বগুড়া', 'জয়পুরহাট'],
  'খুলনা': ['খুলনা', 'বাগেরহাট', 'সাতক্ষীরা', 'যশোর', 'ঝিনাইদহ', 'মাগুরা', 'নড়াইল', 'কুষ্টিয়া', 'চুয়াডাঙ্গা', 'মেহেরপুর'],
  'বরিশাল': ['বরিশাল', 'পটুয়াখালী', 'ভোলা', 'পিরোজপুর', 'বরগুনা', 'ঝালকাঠি'],
  'সিলেট': ['সিলেট', 'মৌলভীবাজার', 'হবিগঞ্জ', 'সুনামগঞ্জ'],
  'রংপুর': ['রংপুর', 'দিনাজপুর', 'কুড়িগ্রাম', 'গাইবান্ধা', 'লালমনিরহাট', 'নীলফামারী', 'পঞ্চগড়', 'ঠাকুরগাঁও'],
  'ময়মনসিংহ': ['ময়মনসিংহ', 'জামালপুর', 'নেত্রকোনা', 'শেরপুর'],
};

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const RELIGIONS = ['ইসলাম', 'হিন্দু', 'বৌদ্ধ', 'খ্রিস্টান', 'অন্যান্য'];
export const FATHER_JOBS = ['চাকুরী', 'ব্যবসা', 'কৃষি', 'শিক্ষকতা', 'প্রবাসী', 'দিনমজুর', 'ইমাম / খতিব', 'অন্যান্য'];
export const MOTHER_JOBS = ['গৃহিণী', 'চাকুরী', 'শিক্ষকতা', 'ব্যবসা', 'অন্যান্য'];
export const ORPHAN = { no: 'না', father: 'পিতা নেই', mother: 'মাতা নেই', both: 'পিতা-মাতা কেউ নেই' } as const;
export const RESIDENCE = ['আবাসিক', 'অনাবাসিক'];
export const GUARDIAN_IS = { father: 'পিতা', mother: 'মাতা', other: 'অন্য কেউ' } as const;
export const REVIEW = { '': 'যাচাই বাকি', selected: 'নির্বাচিত', waiting: 'অপেক্ষমাণ', failed: 'অনির্বাচিত' } as const;
export type ReviewKey = keyof typeof REVIEW;

/** ফর্মে যেসব কাগজ নেওয়া যায় — সবই ছবি (মোবাইলে তোলা ছবি চলবে) */
export const DOC_KINDS = [
  { key: 'birth', label: 'জন্ম নিবন্ধন সনদ' },
  { key: 'nid', label: 'পিতা / মাতার জাতীয় পরিচয়পত্র' },
  { key: 'cert', label: 'পূর্ববর্তী প্রতিষ্ঠানের ছাড়পত্র / সনদ' },
  { key: 'extra', label: 'অন্যান্য কাগজ' },
] as const;
export type DocKey = (typeof DOC_KINDS)[number]['key'];

/** ভর্তির সময় যা জমা দিতে হবে — ডিফল্ট তালিকা (অ্যাডমিন → ফর্মের সেটিংসে বদলানো যায়) */
export const DEFAULT_DOCS_LIST = [
  'শিক্ষার্থীর জন্ম নিবন্ধন সনদের ফটোকপি',
  'শিক্ষার্থীর ২ কপি পাসপোর্ট সাইজ রঙিন ছবি',
  'পিতা ও মাতার জাতীয় পরিচয়পত্রের ফটোকপি',
  'অভিভাবকের ১ কপি পাসপোর্ট সাইজ ছবি',
  'পূর্ববর্তী প্রতিষ্ঠানের ছাড়পত্র / প্রত্যয়নপত্র (প্রযোজ্য হলে)',
  'পূর্ববর্তী পরীক্ষার নম্বরপত্রের ফটোকপি (প্রযোজ্য হলে)',
  'অনলাইন আবেদনের প্রিন্ট কপি',
];
export const docsList = (s: { admissionDocsList?: string }) => {
  const l = (s.admissionDocsList ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
  return l.length ? l : DEFAULT_DOCS_LIST;
};

/** ফাইলের সীমা (ব্রাউজারে ছোট করার পরের মাপ) */
export const PHOTO_MAX = { w: 300, h: 400 };
export const DOC_MAX_SIDE = 1280;
export const FILE_MAX_BYTES = 400 * 1024;
/** সব ফাইল মিলিয়ে — Next.js সার্ভার অ্যাকশনের সীমা (next.config-এ ২ MB) এর নিচে */
export const TOTAL_MAX_BYTES = 1700 * 1024;

const BN = '০১২৩৪৫৬৭৮৯';
/** বাংলা অঙ্ক → ইংরেজি, ফাঁকা ও ড্যাশ বাদ */
export const digits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[\s-]/g, '');
const bnNum = (n: number | string) => String(n).replace(/\d/g, (d) => BN[+d]);

/** +8801…/8801…/বাংলা অঙ্ক → 01XXXXXXXXX */
export function phone11(s: string) {
  const d = digits(s).replace(/^\+/, '');
  return d.startsWith('880') ? d.slice(2) : d;
}

/** নির্দিষ্ট দিনে বয়স: {y, m}; তারিখ ভুল হলে null */
export function ageOn(dob: string, on: string) {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(on);
  if (!a || !b) return null;
  const d = new Date(Date.UTC(+a[1], +a[2] - 1, +a[3]));
  if (d.getUTCMonth() !== +a[2] - 1 || d.getUTCDate() !== +a[3]) return null; // ৩১ ফেব্রুয়ারি ইত্যাদি
  let m = (+b[1] - +a[1]) * 12 + (+b[2] - +a[2]);
  if (+b[3] < +a[3]) m -= 1;
  if (m < 0) return null;
  return { y: Math.floor(m / 12), m: m % 12 };
}
export const ageText = (dob: string, on: string) => {
  const a = ageOn(dob, on);
  return a ? `${bnNum(a.y)} বছর ${bnNum(a.m)} মাস` : '';
};

/** ঠিকানার এক লাইন: per = স্থায়ী, pre = বর্তমান */
export function addressText(d: Record<string, string | undefined>, p: 'per' | 'pre') {
  const v = (k: string) => (d[p + k] ?? '').trim();
  return [v('Village'), v('Post') && `ডাকঘর: ${v('Post')}`, v('Thana') && `থানা/উপজেলা: ${v('Thana')}`, v('District') && `জেলা: ${v('District')}`]
    .filter(Boolean).join(', ');
}

/**
 * আবেদন থেকে ভর্তির সময় শিক্ষার্থীর "ঠিকানা" ঘর: বর্তমান ঠিকানা (স্থায়ীর মতো হলে স্থায়ী)।
 * আবেদন ফর্মে ঠিকানা গ্রাম/ডাকঘর/থানা/জেলা আলাদা ঘরে থাকে, তাই এক লাইনে জুড়ে দেওয়া হয়।
 */
export function admitAddress(d: Record<string, string | undefined>) {
  const pre = d.preSame === 'yes' ? '' : addressText(d, 'pre');
  return (pre || addressText(d, 'per') || (d.address ?? '').trim()).slice(0, 300);
}

/** YYYY-MM-DD কি না — পুরোনো সেটিংসে শেষ তারিখ লেখা হিসেবেও থাকতে পারে ("৩১ জানুয়ারি") */
export const isIso = (v?: string): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** নিয়মাবলি/শাখা — প্রতি লাইনে একটি */
export const lines = (t?: string, max = 20) => (t ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, max);

/** ডেটাবেসে যে কী-গুলো রাখা হয় — এর বাইরে কিছু নেওয়া হয় না */
const TEXT_KEYS = [
  'nameEn', 'dob', 'gender', 'blood', 'religion', 'nationality', 'birthReg',
  'branch', 'residence', 'orphan', 'prevInst', 'prevClass', 'prevResult', 'hifz',
  'fatherBn', 'fatherEn', 'fatherNid', 'fatherJob', 'fatherEdu', 'fatherMobile', 'fatherWhatsapp', 'fatherIncome', 'fatherEmail',
  'motherBn', 'motherEn', 'motherNid', 'motherJob', 'motherMobile', 'motherWhatsapp',
  'guardianIs', 'gName', 'gRelation', 'gMobile', 'gAddress',
  'perVillage', 'perPost', 'perThana', 'perDistrict', 'perDivision',
  'preSame', 'preVillage', 'prePost', 'preThana', 'preDistrict', 'preDivision',
  'note',
] as const;

export type Parsed =
  | { ok: true; studentName: string; guardianName: string; phone: string; classId: string; data: Record<string, string> }
  | { ok: false; error: string; field: string };

/**
 * ফর্মের সব ঘর যাচাই করে ডেটাবেসে রাখার আকারে সাজায়।
 * ব্রাউজারেও একই যাচাই চলে, তাই ভুল থাকলে জমা দেওয়ার আগেই দেখা যায়।
 */
export function parseApplication(raw: Record<string, unknown>, opt: { today: string; branches: string[]; classIds?: string[] }): Parsed {
  const s = (k: string, max = 120) => String(raw[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const fail = (field: string, error: string): Parsed => ({ ok: false, field, error });
  const d: Record<string, string> = {};
  for (const k of TEXT_KEYS) d[k] = s(k, k === 'note' ? 500 : k === 'gAddress' ? 200 : 120);

  const studentName = s('studentName', 80);
  if (studentName.length < 2) return fail('studentName', 'শিক্ষার্থীর নাম (বাংলায়) লিখুন');
  d.nameEn = d.nameEn.toUpperCase();
  if (!/^[A-Z][A-Z .'-]{1,79}$/.test(d.nameEn)) return fail('nameEn', 'শিক্ষার্থীর নাম ইংরেজি বড় হাতের অক্ষরে লিখুন');
  const age = ageOn(d.dob, opt.today);
  if (!age) return fail('dob', 'সঠিক জন্ম তারিখ দিন');
  if (age.y < 3 || age.y > 35) return fail('dob', 'জন্ম তারিখ আবার দেখুন — বয়স মিলছে না');
  if (d.gender !== 'male' && d.gender !== 'female') return fail('gender', 'ছাত্র না ছাত্রী — বাছাই করুন');
  if (d.blood && !BLOOD_GROUPS.includes(d.blood)) d.blood = '';
  if (!d.nationality) d.nationality = 'বাংলাদেশী';
  if (d.birthReg) {
    d.birthReg = digits(d.birthReg);
    if (!/^\d{17}$/.test(d.birthReg)) return fail('birthReg', 'জন্ম নিবন্ধন নম্বর ১৭ সংখ্যার হয়');
  }

  const classId = s('classId', 40);
  if (!classId || (opt.classIds && !opt.classIds.includes(classId))) return fail('classId', 'কোন শ্রেণিতে ভর্তি হতে চায় — বাছাই করুন');
  if (opt.branches.length) {
    if (!opt.branches.includes(d.branch)) return fail('branch', 'শাখা বাছাই করুন');
  } else d.branch = '';
  if (d.residence && !RESIDENCE.includes(d.residence)) d.residence = '';
  if (!(d.orphan in ORPHAN)) d.orphan = 'no';

  if (d.fatherBn.length < 2 && d.orphan !== 'father' && d.orphan !== 'both') return fail('fatherBn', 'পিতার নাম লিখুন');
  if (d.motherBn.length < 2 && d.orphan !== 'mother' && d.orphan !== 'both') return fail('motherBn', 'মাতার নাম লিখুন');
  for (const k of ['fatherNid', 'motherNid'] as const) {
    if (!d[k]) continue;
    d[k] = digits(d[k]);
    if (!/^(\d{10}|\d{13}|\d{17})$/.test(d[k])) return fail(k, 'জাতীয় পরিচয়পত্র নম্বর ১০, ১৩ বা ১৭ সংখ্যার হয়');
  }
  for (const k of ['fatherMobile', 'fatherWhatsapp', 'motherMobile', 'motherWhatsapp', 'gMobile'] as const) {
    if (!d[k]) continue;
    d[k] = phone11(d[k]);
    if (!/^01\d{9}$/.test(d[k])) return fail(k, 'মোবাইল নম্বর ০১ দিয়ে শুরু, ১১ সংখ্যার হবে');
  }
  if (d.fatherEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.fatherEmail)) return fail('fatherEmail', 'ইমেইল ঠিকানা আবার দেখুন');
  if (d.fatherIncome) d.fatherIncome = digits(d.fatherIncome).replace(/[^\d]/g, '').slice(0, 9);

  if (!(d.guardianIs in GUARDIAN_IS)) d.guardianIs = 'father';
  if (d.guardianIs === 'father' && (d.orphan === 'father' || d.orphan === 'both')) d.guardianIs = 'other';
  if (d.guardianIs === 'mother' && (d.orphan === 'mother' || d.orphan === 'both')) d.guardianIs = 'other';
  let guardianName = d.guardianIs === 'father' ? d.fatherBn : d.guardianIs === 'mother' ? d.motherBn : d.gName;
  if (d.guardianIs === 'other') {
    if (d.gName.length < 2) return fail('gName', 'অভিভাবকের নাম লিখুন');
    if (!d.gRelation) return fail('gRelation', 'শিক্ষার্থীর সাথে অভিভাবকের সম্পর্ক লিখুন');
  } else {
    d.gName = d.gRelation = d.gAddress = '';
  }
  guardianName = guardianName.slice(0, 80);

  const phone = phone11(s('smsPhone', 20));
  if (!/^01\d{9}$/.test(phone)) return fail('smsPhone', 'এসএমএস পাওয়ার মোবাইল নম্বর ০১ দিয়ে শুরু, ১১ সংখ্যার হবে');

  for (const k of ['Village', 'Post', 'Thana'] as const) if (!d['per' + k]) return fail('per' + k, 'স্থায়ী ঠিকানার সব ঘর পূরণ করুন');
  if (!DIVISIONS[d.perDivision]) return fail('perDivision', 'স্থায়ী ঠিকানার বিভাগ বাছাই করুন');
  if (!DIVISIONS[d.perDivision].includes(d.perDistrict)) return fail('perDistrict', 'স্থায়ী ঠিকানার জেলা বাছাই করুন');
  if (d.preSame === 'yes') {
    for (const k of ['Village', 'Post', 'Thana', 'District', 'Division']) d['pre' + k] = d['per' + k];
  } else {
    d.preSame = '';
    if (d.preDivision && !DIVISIONS[d.preDivision]) d.preDivision = '';
    if (d.preDistrict && !(DIVISIONS[d.preDivision] ?? []).includes(d.preDistrict)) d.preDistrict = '';
  }

  if (String(raw.pledge ?? '') !== 'yes') return fail('pledge', 'অঙ্গীকারনামায় টিক দিন');

  // ফাঁকা ঘর রাখার দরকার নেই
  for (const k of Object.keys(d)) if (!d[k]) delete d[k];
  return { ok: true, studentName, guardianName, phone, classId, data: d };
}

/** আবেদন দেখানোর জন্য অংশভিত্তিক তালিকা — অ্যাডমিন পাতা ও প্রিন্ট কপি একই ক্রমে দেখায় */
export function sections(d: Record<string, string | undefined>, x: { studentName: string; className: string; phone: string; today: string }) {
  const v = (k: string) => d[k] ?? '';
  const gName = v('guardianIs') === 'other' ? v('gName') : v('guardianIs') === 'mother' ? v('motherBn') : v('fatherBn');
  const out: { title: string; rows: [string, string][] }[] = [
    { title: 'শিক্ষার্থীর তথ্য', rows: [
      ['নাম (বাংলা)', x.studentName], ['নাম (ইংরেজি)', v('nameEn')],
      ['জন্ম তারিখ', v('dob')], ['বয়স (আবেদনের দিন)', v('dob') ? ageText(v('dob'), x.today) : ''],
      ['লিঙ্গ', v('gender') === 'female' ? 'ছাত্রী' : 'ছাত্র'], ['রক্তের গ্রুপ', v('blood')],
      ['ধর্ম', v('religion')], ['জাতীয়তা', v('nationality')], ['জন্ম নিবন্ধন নম্বর', v('birthReg')],
    ] },
    { title: 'ভর্তির তথ্য', rows: [
      ['যে শ্রেণিতে ভর্তি হতে চায়', x.className], ['শাখা', v('branch')], ['আবাসিক / অনাবাসিক', v('residence')],
      ['ইয়াতীম', ORPHAN[(v('orphan') || 'no') as keyof typeof ORPHAN] ?? ''], ['কুরআন / হিফজ', v('hifz')],
      ['পূর্ববর্তী প্রতিষ্ঠান', v('prevInst')], ['পূর্ববর্তী শ্রেণি', v('prevClass')], ['পূর্ববর্তী ফলাফল', v('prevResult')],
    ] },
    { title: 'পিতার তথ্য', rows: [
      ['নাম (বাংলা)', v('fatherBn')], ['নাম (ইংরেজি)', v('fatherEn')], ['পেশা', v('fatherJob')], ['শিক্ষাগত যোগ্যতা', v('fatherEdu')],
      ['মাসিক আয় (সকল উৎস)', v('fatherIncome') ? `৳ ${bnNum(v('fatherIncome'))}` : ''], ['জাতীয় পরিচয়পত্র', v('fatherNid')],
      ['মোবাইল', v('fatherMobile')], ['হোয়াটসঅ্যাপ', v('fatherWhatsapp')], ['ইমেইল', v('fatherEmail')],
    ] },
    { title: 'মাতার তথ্য', rows: [
      ['নাম (বাংলা)', v('motherBn')], ['নাম (ইংরেজি)', v('motherEn')], ['পেশা', v('motherJob')], ['জাতীয় পরিচয়পত্র', v('motherNid')],
      ['মোবাইল', v('motherMobile')], ['হোয়াটসঅ্যাপ', v('motherWhatsapp')],
    ] },
    { title: 'অভিভাবক ও যোগাযোগ', rows: [
      ['অভিভাবক', `${gName}${v('guardianIs') === 'other' && v('gRelation') ? ` (${v('gRelation')})` : ` (${GUARDIAN_IS[(v('guardianIs') || 'father') as keyof typeof GUARDIAN_IS] ?? ''})`}`],
      ['অভিভাবকের মোবাইল', v('gMobile')], ['অভিভাবকের ঠিকানা', v('gAddress')], ['এসএমএস পাওয়ার নম্বর', x.phone],
    ] },
    { title: 'ঠিকানা', rows: [
      ['স্থায়ী ঠিকানা', [addressText(d, 'per'), v('perDivision') && `বিভাগ: ${v('perDivision')}`].filter(Boolean).join(', ')],
      ['বর্তমান ঠিকানা', v('preSame') === 'yes' ? 'স্থায়ী ঠিকানার মতোই' : [addressText(d, 'pre'), v('preDivision') && `বিভাগ: ${v('preDivision')}`].filter(Boolean).join(', ')],
    ] },
  ];
  return out.map((s) => ({ ...s, rows: s.rows.filter(([, val]) => val) })).filter((s) => s.rows.length);
}

/** CSV-র এক ঘর — কমা, উদ্ধৃতি, নতুন লাইন আর স্প্রেডশিটের সূত্র (=,+,-,@) নিরাপদ করে */
export function csvCell(v: unknown) {
  let t = String(v ?? '');
  if (/^[=+\-@]/.test(t) && !/^-?\d/.test(t)) t = "'" + t;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

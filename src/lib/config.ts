/**
 * প্রতিষ্ঠানের কনফিগারেশন — অ্যাডমিন → সেটিংস → কনফিগারেশন।
 * সব থাকে institutions.site (jsonb)-এর ভেতরে `config` আর `examTypeOf` কী-তে, তাই ডেটাবেস আপডেট লাগে না।
 * কিছু সেভ না থাকলে ডিফল্ট — আর ডিফল্ট মানে আগের মতোই সব চালু, যাতে আপডেটের পর কিছু হারিয়ে না যায়।
 * ব্রাউজার আর সার্ভার দুদিকেই চলে (ডেটাবেস নেই): npx tsx scripts/test-config.ts
 */

/* ---------------- মডিউল ---------------- */

/** যেগুলো বন্ধ করা যায়। শিক্ষার্থী, পরীক্ষা, একাডেমিক সেটআপ, ফি, কর্মচারী ও সেটিংস সবসময় চালু (আবশ্যিক)। */
export const MODULES = [
  { key: 'attendance', label: 'হাজিরা', desc: 'দৈনিক উপস্থিতি নেওয়া ও রিপোর্ট', paths: ['/attendance'] },
  { key: 'resultCenter', label: 'ফলাফল কেন্দ্র', desc: 'CQ/MCQ অংশ, অনুমোদনের ধাপ, টেবুলেশন, QR মার্কশিট, পুনঃনিরীক্ষণ', paths: ['/result-center', '/v'] },
  { key: 'certificates', label: 'সনদপত্র', desc: 'প্রশংসাপত্র, ছাড়পত্র, প্রত্যয়নপত্র, চারিত্রিক সনদ — রেজিস্টার ও QR যাচাই', paths: ['/certificates'] },
  { key: 'routine', label: 'ক্লাস রুটিন', desc: 'শাখাভিত্তিক সাপ্তাহিক রুটিন, শিক্ষকের রুটিন, অভিভাবক পোর্টালে', paths: ['/routine'] },
  { key: 'onlinePay', label: 'অনলাইন পেমেন্ট গেটওয়ে', desc: 'অভিভাবক পোর্টাল থেকে বিকাশ/নগদ/কার্ডে সরাসরি ফি (SSLCommerz) — টাকা এলেই রসিদ', paths: ['/online-pay'] },
  { key: 'questions', label: 'প্রশ্নপত্র', desc: 'প্রশ্নব্যাংক, সৃজনশীল ও MCQ প্রশ্নপত্র, একাধিক সেট ও উত্তরমালা — শিক্ষকরা নিজের বিষয়ের প্রশ্ন লেখেন', paths: ['/questions'] },
  { key: 'hifz', label: 'হিফজ বিভাগ', desc: 'সবক, সাবকি, আমুখতা ও পারা অগ্রগতি', paths: ['/hifz'] },
  { key: 'bills', label: 'অন্যদের বিল', desc: 'শিক্ষার্থী ছাড়া অন্যদের বিল — হল/দোকান ভাড়া, বই বিক্রি ইত্যাদি; আদায় ও রসিদ', paths: ['/finance/bills'] },
  { key: 'financeCenter', label: 'হিসাব কেন্দ্র', desc: 'ক্যাশ বুক, ভাউচার, বাজেট, বেতন-ভাতা, আর্থিক রিপোর্ট', paths: ['/finance'] },
  { key: 'paymentVerify', label: 'অনলাইন পেমেন্ট যাচাই', desc: 'অভিভাবকের পাঠানো বিকাশ/নগদ পেমেন্ট মিলিয়ে নেওয়া', paths: ['/verify'] },
  { key: 'accounts', label: 'আয়-ব্যয় (সাধারণ)', desc: 'সহজ আয়-ব্যয়ের খাতা', paths: ['/accounts'] },
  { key: 'hostel', label: 'হোস্টেল', desc: 'আবাসিক শিক্ষার্থী, সিট ও খাবারের হিসাব', paths: ['/hostel'] },
  { key: 'lillah', label: 'লিল্লাহ বোর্ডিং ও দান', desc: 'দান গ্রহণ ও লিল্লাহ বোর্ডিংয়ের হিসাব', paths: ['/lillah'] },
  { key: 'notices', label: 'নোটিশ', desc: 'নোটিশ প্রকাশ (ওয়েবসাইট ও পোর্টালে)', paths: ['/notices'] },
  { key: 'feedback', label: 'মতামত ও অভিযোগ', desc: 'অভিভাবক পোর্টাল (ও চাইলে ওয়েবসাইটের যোগাযোগ পাতা) থেকে মতামত, পরামর্শ, অভিযোগ — উত্তর পোর্টালে দেখায়', paths: ['/feedback'] },
  { key: 'admissions', label: 'অনলাইন ভর্তি', desc: 'ওয়েবসাইটে ভর্তির আবেদন ফর্ম ও আবেদন যাচাই', paths: ['/admissions'] },
  { key: 'staffAttendance', label: 'কর্মচারী হাজিরা', desc: 'নির্দিষ্ট লোকেশনে গিয়ে নিজের মোবাইলে চেক-ইন / চেক-আউট, ছুটির আবেদন', paths: ['/staff-attendance', '/my-attendance'] },
  { key: 'help', label: 'সাহায্য বোতাম', desc: 'প্রতিটি পাতার উপরে "?" — এই পাতায় কী করা যায়, ধাপে ধাপে', paths: [] },
] as const;
export type ModuleKey = (typeof MODULES)[number]['key'];

/* ---------------- ক্লাস রুটিন ---------------- */

/** শনি থেকে বৃহস্পতি (শুক্রবার ছুটি) */
export const DEFAULT_ROUTINE_DAYS = [6, 0, 1, 2, 3, 4];
export const DAY_NAMES = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
export const DEFAULT_PERIODS = [
  { label: '১ম', start: '09:00', end: '09:45' }, { label: '২য়', start: '09:45', end: '10:30' }, { label: '৩য়', start: '10:30', end: '11:15' },
  { label: '৪র্থ', start: '11:30', end: '12:15' }, { label: '৫ম', start: '12:15', end: '13:00' }, { label: '৬ষ্ঠ', start: '13:00', end: '13:45' },
];

/* ---------------- পরীক্ষার ধরন ---------------- */

export type ExamType = {
  key: string;
  name: string;
  /** তালিকায় দেখাবে কি না */
  on: boolean;
  /** বছরে একাধিকবার হয় (ক্লাস টেস্ট ১, ২, ৩…) — নামের শেষে ক্রমিক বসে */
  repeat: boolean;
  /** তৈরির সময়ই ফলাফল কেন্দ্র চালু হবে (CQ/MCQ, অনুমোদন, QR মার্কশিট) */
  advanced: boolean;
};

export const DEFAULT_EXAM_TYPES: ExamType[] = [
  { key: 'ct', name: 'ক্লাস টেস্ট', on: true, repeat: true, advanced: false },
  { key: 't1', name: '১ম সাময়িক পরীক্ষা', on: true, repeat: false, advanced: true },
  { key: 't2', name: '২য় সাময়িক পরীক্ষা', on: true, repeat: false, advanced: true },
  { key: 't3', name: '৩য় সাময়িক পরীক্ষা', on: false, repeat: false, advanced: true },
  { key: 'half', name: 'অর্ধবার্ষিক পরীক্ষা', on: false, repeat: false, advanced: true },
  { key: 'pretest', name: 'নির্বাচনী পরীক্ষা', on: true, repeat: false, advanced: true },
  { key: 'test', name: 'টেস্ট পরীক্ষা', on: true, repeat: false, advanced: true },
  { key: 'model', name: 'মডেল টেস্ট', on: false, repeat: true, advanced: false },
  { key: 'final', name: 'বার্ষিক / ফাইনাল পরীক্ষা', on: true, repeat: false, advanced: true },
];

/* ---------------- ফলাফলের ডিফল্ট ও মার্কশিট ---------------- */

export type ResultDefaults = {
  preset: string; passPct: number; componentPass: boolean; optionalBonus: number; graceMax: number; graceSubjects: number;
};
export type MarksheetOptions = {
  merit: boolean; sectionMerit: boolean; scale: boolean; qr: boolean; gpaPlain: boolean;
  /** স্বাক্ষরের ঘর — ফাঁকা রাখলে সেই ঘর থাকবে না; শেষটা ফাঁকা হলে প্রতিষ্ঠান-প্রধানের পদবি বসে */
  sign1: string; sign2: string; sign3: string;
};

export type LeaveType = { name: string; days: number | null; paid: boolean };
export type StaffAttOptions = {
  /** GPS এর চেয়ে কম নির্ভুল (মিটার) হলে হাজিরা নেবে না */
  maxAccuracy: number;
  /** এক কর্মী শুধু নিজের নিবন্ধিত মোবাইল থেকে */
  deviceLock: boolean;
  /** কর্মী নিজে ছুটির আবেদন করতে পারবেন */
  selfLeave: boolean;
  leaveTypes: LeaveType[];
};
export const DEFAULT_STAFF_ATT: StaffAttOptions = {
  maxAccuracy: 100, deviceLock: true, selfLeave: true,
  leaveTypes: [
    { name: 'নৈমিত্তিক ছুটি', days: 10, paid: true },
    { name: 'অসুস্থতাজনিত ছুটি', days: 14, paid: true },
    { name: 'বিনা বেতনে ছুটি', days: null, paid: false },
  ],
};

/** মোবাইলে অ্যাপের মতো চেহারা ও হোম স্ক্রিনে ইনস্টল (PWA) — সব ডিফল্ট চালু */
export type MobileOptions = {
  /** হোম স্ক্রিনে যোগ করা যাবে (manifest, আইকন, অফলাইন পাতা) */
  pwa: boolean;
  /** "হোম স্ক্রিনে যোগ করুন" বার্তা দেখাবে */
  installPrompt: boolean;
  /** পাবলিক ওয়েবসাইট: অ্যাপের মতো হেডার ও নিচের মেনু */
  siteTabs: boolean;
  /** অ্যাডমিন / শিক্ষক প্যানেল: নিচের মেনু, মোবাইল ড্যাশবোর্ড, ট্যাপে হাজিরা */
  adminTabs: boolean;
  /** অভিভাবক পোর্টাল: নিচের মেনু ও মোবাইল হোম */
  portalTabs: boolean;
  /** হোম স্ক্রিনে আইকনের নিচের ছোট নাম — ফাঁকা = প্রতিষ্ঠানের নামের প্রথম অংশ */
  shortName: string;
};
export const DEFAULT_MOBILE: MobileOptions = { pwa: true, installPrompt: true, siteTabs: true, adminTabs: true, portalTabs: true, shortName: '' };

/* ---------------- অনুমতি (কে সম্পাদনা / বাতিল / মুছতে পারবেন) ---------------- */

/** owners = শুধু মূল অ্যাডমিন, admins = সব অ্যাডমিন, staff = অ্যাডমিন ও হিসাবরক্ষক */
export type PermLevel = 'owners' | 'admins' | 'staff';
export type PermOptions = {
  /** মূল অ্যাডমিন / প্রতিষ্ঠান-প্রধানের userId — ফাঁকা থাকলে সব অ্যাডমিনই মূল অ্যাডমিন */
  owners: string[];
  /** টাকার লেনদেন সম্পাদনা (রসিদ, ভাউচার, আয়-ব্যয়, স্থানান্তর, দান) */
  finEdit: PermLevel;
  /** টাকার লেনদেন বাতিল ও বাতিল থেকে ফেরত */
  finVoid: PermLevel;
  /** অন্যান্য তথ্য মোছা (নোটিশ, পরীক্ষা, শ্রেণি/শাখা/বিষয়, ভর্তি আবেদন, শিক্ষার্থী) — হিসাবরক্ষক কখনো নয় */
  otherDelete: Exclude<PermLevel, 'staff'>;
  /** খরচের আবেদন অনুমোদন (অনুমোদনের ধাপ চালু থাকলে) */
  approve: Exclude<PermLevel, 'staff'>;
};

/* ---------------- হিসাবের বাড়তি সুবিধা ও WhatsApp ---------------- */
export type FinanceOptions = {
  /** এক ভাউচারে একাধিক লাইন (যেমন একই দোকান থেকে কয়েকটা জিনিস) */
  voucherLines: boolean;
  /** ভাউচারে বিল/রসিদের ছবি যুক্ত করা */
  voucherPhoto: boolean;
  /** off = সরাসরি ভাউচার; accountant = হিসাবরক্ষকের খরচ অনুমোদনের পর; all = সবার খরচ অনুমোদনের পর */
  approval: 'off' | 'accountant' | 'all';
};
export const DEFAULT_FINANCE: FinanceOptions = { voucherLines: true, voucherPhoto: true, approval: 'off' };
export type ShareOptions = {
  /** রসিদ/ভাউচার/বিল WhatsApp-এ পাঠানোর বোতাম */
  whatsapp: boolean;
  /** বার্তায় রসিদ দেখার লিংক (লগইন ছাড়া খোলে, অনুমান করা যায় না এমন ঠিকানা) */
  publicLink: boolean;
};
export const DEFAULT_SHARE: ShareOptions = { whatsapp: true, publicLink: true };
export const DEFAULT_PERMS: PermOptions = { owners: [], finEdit: 'owners', finVoid: 'owners', otherDelete: 'admins', approve: 'owners' };
export const PERM_LABEL: Record<PermLevel, string> = { owners: 'শুধু মূল অ্যাডমিন', admins: 'সব অ্যাডমিন', staff: 'অ্যাডমিন ও হিসাবরক্ষক' };
const isLevel = (v: unknown): v is PermLevel => v === 'owners' || v === 'admins' || v === 'staff';

/** ড্যাশবোর্ডের দ্রুত কাজের বোতাম (lib/quick.ts-এর key, এই ক্রমে) */
export type DashboardOptions = { quick: string[] };
const QUICK_KEYS = ['fee', 'attendance', 'marks', 'admit', 'voucher', 'donation', 'bill', 'verify', 'transactions', 'dues', 'notice', 'admissions', 'staff'];
export const DEFAULT_DASHBOARD: DashboardOptions = { quick: ['fee', 'attendance', 'marks', 'admit', 'voucher', 'notice'] };

export type AppConfig = {
  modules: Record<ModuleKey, boolean>;
  examTypes: ExamType[];
  result: ResultDefaults;
  marksheet: MarksheetOptions;
  staffAtt: StaffAttOptions;
  mobile: MobileOptions;
  perms: PermOptions;
  finance: FinanceOptions;
  share: ShareOptions;
  dashboard: DashboardOptions;
  /** নিষ্ক্রিয় শ্রেণি: নতুন ভর্তি ও অনলাইন আবেদনে দেখায় না; আগের শিক্ষার্থী ও সব তথ্য আগের মতো থাকে */
  inactiveClasses: string[];
  /** বর্ষ সমাপনী: কোন শ্রেণির পর কোন শ্রেণি (classId → classId বা 'graduate') — শেষবার যা বাছাই হয়েছিল */
  promoteMap: Record<string, string>;
  /** প্রাথমিক ডাটা এন্ট্রি: চালু থাকলে নতুন শিক্ষার্থী যোগ করলে ভর্তি ফি ও চলতি মাসের বেতন নিজে থেকে বসে না */
  entryMode: boolean;
  /** সনদপত্রের লেখা — ধরন অনুযায়ী, ফাঁকা হলে ডিফল্ট */
  certTemplates: Partial<Record<string, string>>;
  /** ক্লাস রুটিন: কোন কোন বার (০=রবি … ৬=শনি) আর পিরিয়ডের সময় */
  routine: { days: number[]; periods: { label: string; start: string; end: string }[] };
  /** অনলাইন পেমেন্ট — গোপন পাসওয়ার্ড এখানে নেই (site.gatewaySecret, শুধু সার্ভারে) */
  gateway: { enabled: boolean; sandbox: boolean; storeId: string };
  /** মতামত: ওয়েবসাইটের যোগাযোগ পাতায় বার্তার ফর্ম */
  feedback: { publicForm: boolean };
};
/** jsonb-তে যেমন থাকে — সব ঐচ্ছিক */
export type StoredConfig = {
  modules?: Partial<Record<string, boolean>>;
  examTypes?: ExamType[];
  result?: Partial<ResultDefaults>;
  marksheet?: Partial<MarksheetOptions>;
  staffAtt?: Partial<StaffAttOptions>;
  mobile?: Partial<MobileOptions>;
  perms?: Partial<PermOptions>;
  finance?: Partial<FinanceOptions>;
  share?: Partial<ShareOptions>;
  dashboard?: Partial<DashboardOptions>;
  /** নিষ্ক্রিয় শ্রেণির id — একাডেমিক সেটআপ থেকে সুইচ */
  inactiveClasses?: string[];
  promoteMap?: Record<string, string>;
  entryMode?: boolean;
  certTemplates?: Partial<Record<string, string>>;
  routine?: { days?: number[]; periods?: { label?: string; start?: string; end?: string }[] };
  gateway?: { enabled?: boolean; sandbox?: boolean; storeId?: string };
  feedback?: { publicForm?: boolean };
};

export const DEFAULT_RESULT: ResultDefaults = { preset: 'bd5', passPct: 33, componentPass: true, optionalBonus: 2, graceMax: 0, graceSubjects: 0 };
export const DEFAULT_MARKSHEET: MarksheetOptions = {
  merit: true, sectionMerit: true, scale: true, qr: true, gpaPlain: true, sign1: 'শ্রেণি শিক্ষক', sign2: 'অভিভাবক', sign3: '',
};

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const num = (v: unknown, d: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : d);
const str = (v: unknown, d: string, max = 60) => (typeof v === 'string' ? v.slice(0, max) : d);

/** সেভ করা অংশ + ডিফল্ট = পূর্ণ কনফিগারেশন। ভুল/পুরোনো মান থাকলে ডিফল্টে ফেরে। */
export function getConfig(site: { config?: StoredConfig } | null | undefined, instType?: string): AppConfig {
  const c: StoredConfig = (site?.config && typeof site.config === 'object' ? site.config : {}) as StoredConfig;
  const modules = Object.fromEntries(MODULES.map((m) => [m.key, bool(c.modules?.[m.key], true)])) as Record<ModuleKey, boolean>;
  const types = Array.isArray(c.examTypes) ? cleanExamTypes(c.examTypes) : [];
  const r = c.result ?? {};
  const m = c.marksheet ?? {};
  const sa = c.staffAtt ?? {};
  const mo = c.mobile ?? {};
  const pe = c.perms ?? {};
  const fi = c.finance ?? {};
  const sh = c.share ?? {};
  const lts = Array.isArray(sa.leaveTypes) ? cleanLeaveTypes(sa.leaveTypes) : [];
  return {
    modules,
    examTypes: types.length ? types : DEFAULT_EXAM_TYPES.map((t) => ({ ...t })),
    result: {
      preset: str(r.preset, instType === 'qawmi' ? 'qawmi' : DEFAULT_RESULT.preset, 20),
      passPct: num(r.passPct, DEFAULT_RESULT.passPct, 1, 100),
      componentPass: bool(r.componentPass, DEFAULT_RESULT.componentPass),
      optionalBonus: num(r.optionalBonus, DEFAULT_RESULT.optionalBonus, 0, 5),
      graceMax: num(r.graceMax, 0, 0, 20),
      graceSubjects: num(r.graceSubjects, 0, 0, 10),
    },
    marksheet: {
      merit: bool(m.merit, true), sectionMerit: bool(m.sectionMerit, true), scale: bool(m.scale, true), qr: bool(m.qr, true), gpaPlain: bool(m.gpaPlain, true),
      sign1: str(m.sign1, DEFAULT_MARKSHEET.sign1), sign2: str(m.sign2, DEFAULT_MARKSHEET.sign2), sign3: str(m.sign3, ''),
    },
    staffAtt: {
      maxAccuracy: num(sa.maxAccuracy, DEFAULT_STAFF_ATT.maxAccuracy, 10, 1000),
      deviceLock: bool(sa.deviceLock, true), selfLeave: bool(sa.selfLeave, true),
      leaveTypes: lts.length ? lts : DEFAULT_STAFF_ATT.leaveTypes.map((t) => ({ ...t })),
    },
    mobile: {
      pwa: bool(mo.pwa, true), installPrompt: bool(mo.installPrompt, true),
      siteTabs: bool(mo.siteTabs, true), adminTabs: bool(mo.adminTabs, true), portalTabs: bool(mo.portalTabs, true),
      shortName: str(mo.shortName, '', 20).trim(),
    },
    perms: {
      owners: Array.isArray(pe.owners) ? [...new Set(pe.owners.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 20) : [],
      finEdit: isLevel(pe.finEdit) ? pe.finEdit : DEFAULT_PERMS.finEdit,
      finVoid: isLevel(pe.finVoid) ? pe.finVoid : DEFAULT_PERMS.finVoid,
      otherDelete: pe.otherDelete === 'owners' ? 'owners' : 'admins',
      approve: pe.approve === 'admins' ? 'admins' : 'owners',
    },
    finance: {
      voucherLines: bool(fi.voucherLines, true), voucherPhoto: bool(fi.voucherPhoto, true),
      approval: fi.approval === 'accountant' || fi.approval === 'all' ? fi.approval : 'off',
    },
    share: { whatsapp: bool(sh.whatsapp, true), publicLink: bool(sh.publicLink, true) },
    dashboard: {
      quick: Array.isArray(c.dashboard?.quick)
        ? [...new Set(c.dashboard.quick.filter((k): k is string => typeof k === 'string' && QUICK_KEYS.includes(k)))]
        : [...DEFAULT_DASHBOARD.quick],
    },
    inactiveClasses: Array.isArray(c.inactiveClasses) ? c.inactiveClasses.filter((x): x is string => typeof x === 'string').slice(0, 200) : [],
    promoteMap: Object.fromEntries(Object.entries(c.promoteMap && typeof c.promoteMap === 'object' && !Array.isArray(c.promoteMap) ? c.promoteMap : {})
      .filter((e): e is [string, string] => typeof e[1] === 'string').slice(0, 200)),
    entryMode: c.entryMode === true,
    certTemplates: Object.fromEntries(Object.entries(c.certTemplates && typeof c.certTemplates === 'object' ? c.certTemplates : {})
      .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].trim().length > 0).map(([k, v]) => [k, v.slice(0, 5000)])),
    routine: {
      days: Array.isArray(c.routine?.days) && c.routine!.days!.length
        ? [...new Set(c.routine!.days!.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
        : DEFAULT_ROUTINE_DAYS,
      periods: Array.isArray(c.routine?.periods) && c.routine!.periods!.length
        ? c.routine!.periods!.slice(0, 12).map((p, i) => ({ label: String(p?.label ?? '').slice(0, 30) || `${i + 1}`, start: String(p?.start ?? '').slice(0, 5), end: String(p?.end ?? '').slice(0, 5) }))
        : DEFAULT_PERIODS,
    },
    gateway: { enabled: c.gateway?.enabled === true, sandbox: c.gateway?.sandbox !== false, storeId: String(c.gateway?.storeId ?? '').slice(0, 80) },
    feedback: { publicForm: c.feedback?.publicForm !== false },
  };
}

/** ছুটির ধরন পরিষ্কার: নাম অনন্য, দিন ০–৩৬৫ বা সীমাহীন (null) */
export function cleanLeaveTypes(list: unknown[]): LeaveType[] {
  const out: LeaveType[] = [];
  for (const raw of list.slice(0, 20)) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    const name = String(t.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name || out.some((x) => x.name === name)) continue;
    const d = t.days === null || t.days === '' || t.days === undefined ? null : Number(t.days);
    out.push({ name, days: d === null || !Number.isFinite(d) ? null : Math.max(0, Math.min(365, Math.round(d))), paid: bool(t.paid, true) });
  }
  return out;
}

/** পরীক্ষার ধরনের তালিকা পরিষ্কার: ফাঁকা নাম বাদ, কী অনন্য, সর্বোচ্চ ৩০টি */
export function cleanExamTypes(list: unknown[]): ExamType[] {
  const out: ExamType[] = [];
  const keys = new Set<string>();
  for (const raw of list.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Record<string, unknown>;
    const name = String(t.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) continue;
    let key = String(t.key ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
    if (!key || keys.has(key)) { let i = out.length + 1; while (keys.has('x' + i)) i++; key = 'x' + i; }
    keys.add(key);
    out.push({ key, name, on: bool(t.on, true), repeat: bool(t.repeat, false), advanced: bool(t.advanced, false) });
  }
  return out;
}

/** অ্যাডমিন মেনুর কোনো লিংক কোন মডিউলের — আবশ্যিক হলে null */
export function moduleOfPath(path: string): ModuleKey | null {
  for (const m of MODULES) for (const p of m.paths) if (path === p || path.startsWith(p + '/')) return m.key;
  return null;
}
export const pathEnabled = (cfg: AppConfig, path: string) => {
  const m = moduleOfPath(path);
  return m === null || cfg.modules[m];
};

const BN = '০১২৩৪৫৬৭৮৯';
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[+d]);

/** নতুন পরীক্ষার নাম: নাম দেওয়া থাকলে সেটাই; না থাকলে ধরনের নাম, বারবার হয় এমন ধরনে ক্রমিকসহ (ক্লাস টেস্ট ৩) */
export function suggestExamName(type: ExamType, given: string, sameTypeCount: number) {
  const g = given.replace(/\s+/g, ' ').trim();
  if (g) return g;
  return type.repeat ? `${type.name} ${bn(sameTypeCount + 1)}` : type.name;
}

/** হোম স্ক্রিনের ছোট নাম: সেটিং থাকলে সেটা, না হলে নামের প্রথম দুই শব্দ (প্রায় ১২টি দেখা-অক্ষরের মধ্যে) */
export function appShortName(name: string, given?: string) {
  const g = (given ?? '').trim();
  if (g) return g.slice(0, 20);
  const w = name.replace(/\s+/g, ' ').trim().split(' ');
  let out = w[0] ?? name;
  if (w[1] && (out + ' ' + w[1]).length <= 20) out += ' ' + w[1]; // বাংলার কার-চিহ্নও অক্ষর গোনে, তাই ২০
  return out;
}

/** সক্রিয় শ্রেণিগুলো — keep দিলে সেই শ্রেণি নিষ্ক্রিয় হলেও থাকে (যেমন শিক্ষার্থীর এখনকার শ্রেণি) */
export function activeClasses<T extends { id: string }>(list: T[], cfg: AppConfig, keep?: string | null) {
  const off = new Set(cfg.inactiveClasses);
  return list.filter((c) => !off.has(c.id) || c.id === keep);
}

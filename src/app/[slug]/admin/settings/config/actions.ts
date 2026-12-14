'use server';
import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { cleanExamTypes, DEFAULT_MARKSHEET, getConfig, MODULES, type PermLevel } from '@/lib/config';
import { isOwner } from '@/lib/perms';
import { QUICK } from '@/lib/quick';
import { adminIdsOf } from '@/lib/perms-server';
import { instBase } from '@/lib/paths';
import { SCALE_PRESETS } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

type Part = 'modules' | 'examTypes' | 'result' | 'marksheet' | 'mobile' | 'perms' | 'finance' | 'share' | 'dashboard';
const BN = '০১২৩৪৫৬৭৮৯';
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).trim();

/** site.config-এর একটা অংশ পরমাণুভাবে বদলানো — অন্য সেটিংস (ওয়েবসাইট, ভর্তি) অক্ষত থাকে */
async function savePart(slug: string, part: Part, build: (fd: FormData) => unknown, fd: FormData | null) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '';
  try {
    const value = fd ? build(fd) : null; // null = ডিফল্টে ফেরা
    await db.update(institutions).set({
      site: value === null
        ? sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) - ${part}::text)`
        : sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${JSON.stringify({ [part]: value })}::jsonb)`,
    }).where(eq(institutions.id, inst.id));
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/settings/config?` + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + part) + `#${part}`);
}

export async function saveModules(slug: string, fd: FormData) {
  await savePart(slug, 'modules', (f) => Object.fromEntries(MODULES.map((m) => [m.key, f.get('m_' + m.key) === 'on'])), fd);
}

export async function saveExamTypes(slug: string, fd: FormData) {
  await savePart(slug, 'examTypes', (f) => {
    let raw: unknown;
    try { raw = JSON.parse(String(f.get('types') ?? '[]')); } catch { throw new UserError('তালিকা পড়া যায়নি'); }
    if (!Array.isArray(raw)) throw new UserError('তালিকা পড়া যায়নি');
    const list = cleanExamTypes(raw);
    if (!list.length) throw new UserError('অন্তত একটি পরীক্ষার ধরন রাখুন');
    if (!list.some((t) => t.on)) throw new UserError('অন্তত একটি ধরন চালু রাখুন');
    return list;
  }, fd);
}

export async function saveResultDefaults(slug: string, fd: FormData) {
  await savePart(slug, 'result', (f) => {
    const n = (k: string, min: number, max: number, label: string) => {
      const v = Number(ascii(String(f.get(k) ?? '')));
      if (!Number.isFinite(v) || v < min || v > max) throw new UserError(`${label}: ${min}–${max} এর মধ্যে দিন`);
      return v;
    };
    const preset = String(f.get('preset') ?? 'bd5');
    if (!SCALE_PRESETS[preset]) throw new UserError('গ্রেড স্কেল বাছাই করুন');
    return {
      preset, passPct: Math.round(n('passPct', 1, 100, 'পাস নম্বর')), componentPass: f.get('componentPass') === 'on',
      optionalBonus: n('optionalBonus', 0, 5, '৪র্থ বিষয়ের বাদ'), graceMax: Math.round(n('graceMax', 0, 20, 'গ্রেস নম্বর')),
      graceSubjects: Math.round(n('graceSubjects', 0, 10, 'গ্রেসের বিষয়')),
    };
  }, fd);
}

export async function saveMarksheet(slug: string, fd: FormData) {
  await savePart(slug, 'marksheet', (f) => ({
    merit: f.get('merit') === 'on', sectionMerit: f.get('sectionMerit') === 'on', scale: f.get('scale') === 'on',
    qr: f.get('qr') === 'on', gpaPlain: f.get('gpaPlain') === 'on',
    sign1: String(f.get('sign1') ?? DEFAULT_MARKSHEET.sign1).trim().slice(0, 60),
    sign2: String(f.get('sign2') ?? DEFAULT_MARKSHEET.sign2).trim().slice(0, 60),
    sign3: String(f.get('sign3') ?? '').trim().slice(0, 60),
  }), fd);
}

export async function saveMobile(slug: string, fd: FormData) {
  await savePart(slug, 'mobile', (f) => ({
    pwa: f.get('pwa') === 'on', installPrompt: f.get('installPrompt') === 'on',
    siteTabs: f.get('siteTabs') === 'on', adminTabs: f.get('adminTabs') === 'on', portalTabs: f.get('portalTabs') === 'on',
    shortName: String(f.get('shortName') ?? '').replace(/\s+/g, ' ').trim().slice(0, 20),
  }), fd);
}

/** অনুমতি — শুধু মূল অ্যাডমিন বদলাতে পারেন (কেউ বাছাই করা না থাকলে যেকোনো অ্যাডমিন) */
export async function savePerms(slug: string, fd: FormData) {
  const { inst, session, role } = await requireMember(slug, ['admin']);
  const admins = await adminIdsOf(inst.id);
  const cur = getConfig(inst.site, inst.type).perms;
  if (!isOwner({ role, userId: session.uid, platform: session.platform }, cur.owners, admins)) {
    redirect(`${instBase(slug)}/admin/settings/config?e=` + encodeURIComponent('অনুমতি শুধু মূল অ্যাডমিন বদলাতে পারেন') + '#perms');
  }
  await savePart(slug, 'perms', (f) => {
    const lv = (k: string, d: PermLevel): PermLevel => { const v = String(f.get(k) ?? ''); return v === 'owners' || v === 'admins' || v === 'staff' ? v : d; };
    const owners = f.getAll('owners').map(String).filter((x) => admins.includes(x));
    // নিজেকে বাদ দিয়ে অন্যদের মূল অ্যাডমিন করলে নিজেই আটকে যেতে পারেন — তাই প্ল্যাটফর্ম ছাড়া নিজে থাকতেই হবে
    if (owners.length && !session.platform && !owners.includes(session.uid)) throw new UserError('মূল অ্যাডমিনের তালিকায় নিজেকেও রাখুন');
    const od = String(f.get('otherDelete') ?? '');
    return { owners, finEdit: lv('finEdit', 'owners'), finVoid: lv('finVoid', 'owners'), otherDelete: od === 'owners' ? 'owners' : 'admins', approve: String(f.get('approve')) === 'admins' ? 'admins' : 'owners' };
  }, fd);
}

export async function saveFinance(slug: string, fd: FormData) {
  await savePart(slug, 'finance', (f) => {
    const a = String(f.get('approval') ?? 'off');
    return { voucherLines: f.get('voucherLines') === 'on', voucherPhoto: f.get('voucherPhoto') === 'on', approval: a === 'accountant' || a === 'all' ? a : 'off' };
  }, fd);
}

export async function saveShare(slug: string, fd: FormData) {
  await savePart(slug, 'share', (f) => ({ whatsapp: f.get('whatsapp') === 'on', publicLink: f.get('publicLink') === 'on' }), fd);
}

export async function saveDashboard(slug: string, fd: FormData) {
  await savePart(slug, 'dashboard', (f) => ({ quick: QUICK.map((q) => q.key).filter((k) => f.get('q_' + k) === 'on') }), fd);
}

export async function resetPart(slug: string, part: Part) {
  if (!['modules', 'examTypes', 'result', 'marksheet', 'mobile', 'dashboard'].includes(part)) return;
  await savePart(slug, part, () => null, null);
}

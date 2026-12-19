/**
 * অভিভাবকের মতামত ও অভিযোগ — বিষয়, অবস্থা, যাচাই। ডেটাবেস ছাড়া — scripts/test-feedback.ts
 */
import type { FeedbackStatus } from '@/db/schema-extra';

export const FEEDBACK_CATS: { key: string; label: string }[] = [
  { key: 'study', label: 'পড়াশোনা' }, { key: 'teacher', label: 'শিক্ষক' }, { key: 'fee', label: 'ফি ও হিসাব' },
  { key: 'hostel', label: 'হোস্টেল ও খাবার' }, { key: 'transport', label: 'যাতায়াত' }, { key: 'suggestion', label: 'পরামর্শ' },
  { key: 'complaint', label: 'অভিযোগ' }, { key: 'praise', label: 'প্রশংসা' }, { key: 'other', label: 'অন্যান্য' },
];
export const catLabel = (k: string) => FEEDBACK_CATS.find((c) => c.key === k)?.label ?? 'অন্যান্য';
export const cleanCat = (k: unknown) => (FEEDBACK_CATS.some((c) => c.key === k) ? String(k) : 'other');

export const FEEDBACK_STATUS: Record<FeedbackStatus, { label: string; cls: string }> = {
  new: { label: 'নতুন', cls: 'bad' }, seen: { label: 'দেখা হয়েছে', cls: '' }, resolved: { label: 'সমাধান হয়েছে', cls: 'ok' },
};
export const isFeedbackStatus = (v: unknown): v is FeedbackStatus => v === 'new' || v === 'seen' || v === 'resolved';

/** লেখা পরিষ্কার: বাড়তি ফাঁকা লাইন বাদ, দৈর্ঘ্য সীমা; ছোট হলে ত্রুটি */
export function cleanMessage(raw: unknown, max = 2000): { ok: true; text: string } | { ok: false; error: string } {
  const text = String(raw ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 10) return { ok: false, error: 'একটু বিস্তারিত লিখুন (অন্তত ১০ অক্ষর)' };
  if (text.length > max) return { ok: false, error: `লেখা অনেক বড় — ${max} অক্ষরের মধ্যে রাখুন` };
  // লিংকে ভরা বার্তা সাধারণত স্প্যাম
  if ((text.match(/https?:\/\//g) ?? []).length > 3) return { ok: false, error: 'বার্তায় এত লিংক দেওয়া যাবে না' };
  return { ok: true, text };
}

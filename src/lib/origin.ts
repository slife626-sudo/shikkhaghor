import 'server-only';
import { headers } from 'next/headers';

/** সাইটের মূল ঠিকানা: APP_URL থাকলে সেটা, নইলে এই রিকোয়েস্টের ডোমেইন (QR, শেয়ার, গেটওয়ের ফেরত-লিংক) */
export async function siteOrigin() {
  const env = (process.env.APP_URL ?? '').replace(/\/+$/, '');
  if (env) return env;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/**
 * রিকোয়েস্ট না দেখেই মূল ঠিকানা (APP_URL, নইলে Vercel-এর প্রোডাকশন ডোমেইন) — মেটাডেটায় এটাই,
 * কারণ headers() পড়লে ক্যাশ করা পাবলিক পাতাগুলোও প্রতিবার নতুন করে তৈরি হতো।
 */
export function staticOrigin() {
  const env = (process.env.APP_URL ?? '').replace(/\/+$/, '');
  if (env) return env;
  const v = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return v ? `https://${v}` : null;
}

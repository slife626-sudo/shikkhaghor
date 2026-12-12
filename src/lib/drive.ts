import 'server-only';
/**
 * Google Drive — শুধু PDF রাখার জায়গা হিসেবে।
 *
 * কীভাবে কাজ করে:
 * - প্ল্যাটফর্মের একটা Google অ্যাকাউন্টের OAuth refresh token দিয়ে সার্ভার Drive API ডাকে।
 *   scope শুধু drive.file — অ্যাপ নিজে যেসব ফাইল তৈরি করেছে শুধু সেগুলোই দেখতে পায়, ড্রাইভের বাকি কিছু নয়।
 * - ফাইলগুলো ব্যক্তিগত (private) থাকে, কারও সাথে শেয়ার হয় না।
 * - দর্শক কখনো drive.google.com দেখে না: /f/[id] রুট সার্ভার থেকে ফাইলটা স্ট্রিম করে দেয়,
 *   আর /[slug]/docs/[id] পেজে প্রতিষ্ঠানের নিজের ডিজাইনে pdf.js দিয়ে দেখানো হয়।
 * - প্রতিটি প্রতিষ্ঠানের জন্য Drive-এ আলাদা ফোল্ডার।
 */
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, institutions } from '@/db/schema';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

let cached: { token: string; exp: number } | null = null;

export async function driveToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error('Google Drive সেটআপ করা নেই (GOOGLE_CLIENT_ID / SECRET / REFRESH_TOKEN)');
  }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Drive token নেওয়া যায়নি: ${r.status} ${await r.text()}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const t = await driveToken();
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, ...(init.headers || {}) },
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Drive API ${r.status}: ${await r.text()}`);
  return r.json() as Promise<T>;
}

async function createFolder(name: string, parent?: string) {
  const f = await api<{ id: string }>('/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }),
  });
  return f.id;
}

/** প্ল্যাটফর্মের মূল ফোল্ডার — প্রথমবার নিজে তৈরি করে আইডি ডেটাবেসে রাখে */
async function rootFolder() {
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, 'drive_root_folder') });
  if (row) return row.value;
  const id = await createFolder('Shikkhaghor Files');
  await db.insert(appSettings).values({ key: 'drive_root_folder', value: id }).onConflictDoNothing();
  const again = await db.query.appSettings.findFirst({ where: eq(appSettings.key, 'drive_root_folder') });
  return again!.value;
}

/** প্রতিষ্ঠানের নিজের ফোল্ডার */
export async function institutionFolder(inst: { id: string; slug: string; driveFolderId: string | null }) {
  if (inst.driveFolderId) return inst.driveFolderId;
  const id = await createFolder(inst.slug, await rootFolder());
  await db.update(institutions).set({ driveFolderId: id }).where(eq(institutions.id, inst.id));
  return id;
}

/**
 * ব্রাউজার যেন সরাসরি Google-এ ফাইল পাঠাতে পারে, তার জন্য resumable upload session।
 * এতে বড় PDF Vercel ফাংশনের ভেতর দিয়ে যায় না (ফাংশনের রিকোয়েস্ট বডির সীমা ৪.৫ MB)।
 * Origin হেডার দিলে Google ওই ডোমেইন থেকে আসা PUT রিকোয়েস্টে CORS অনুমতি দেয়।
 */
export async function createUploadSession(o: { name: string; mime: string; size: number; folderId: string; origin: string }) {
  const t = await driveToken();
  const r = await fetch(`${UPLOAD}/files?uploadType=resumable&fields=id,name,size,mimeType,parents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${t}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': o.mime,
      'X-Upload-Content-Length': String(o.size),
      Origin: o.origin,
    },
    body: JSON.stringify({ name: o.name, parents: [o.folderId], mimeType: o.mime }),
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Upload session তৈরি হয়নি: ${r.status} ${await r.text()}`);
  const loc = r.headers.get('location');
  if (!loc) throw new Error('Upload session URL পাওয়া যায়নি');
  return loc;
}

/** ছোট ফাইল (৪ MB পর্যন্ত) সার্ভার দিয়ে আপলোড — সরাসরি আপলোড ব্যর্থ হলে বিকল্প পথ */
export async function uploadSmall(o: { name: string; mime: string; data: ArrayBuffer; folderId: string }) {
  const t = await driveToken();
  const boundary = 'sg' + crypto.randomUUID();
  const meta = JSON.stringify({ name: o.name, parents: [o.folderId], mimeType: o.mime });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
    `--${boundary}\r\nContent-Type: ${o.mime}\r\n\r\n`,
    o.data,
    `\r\n--${boundary}--`,
  ]);
  const r = await fetch(`${UPLOAD}/files?uploadType=multipart&fields=id,name,size,mimeType,parents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Drive আপলোড ব্যর্থ: ${r.status} ${await r.text()}`);
  return (await r.json()) as DriveMeta;
}

export type DriveMeta = { id: string; name: string; size?: string; mimeType: string; parents?: string[] };

export function driveMeta(fileId: string) {
  return api<DriveMeta>(`/files/${encodeURIComponent(fileId)}?fields=id,name,size,mimeType,parents`);
}

/** ফাইলের বাইট — Range হেডার সমর্থন করে, যাতে বড় PDF টুকরো টুকরো আসতে পারে */
export async function driveDownload(fileId: string, range?: string | null) {
  const t = await driveToken();
  return fetch(`${API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${t}`, ...(range ? { Range: range } : {}) },
    cache: 'no-store',
  });
}

export async function driveDelete(fileId: string) {
  const t = await driveToken();
  await fetch(`${API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } });
}

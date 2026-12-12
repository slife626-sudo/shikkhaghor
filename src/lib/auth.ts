import 'server-only';
import { eq } from 'drizzle-orm';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from '@/db';
import { users } from '@/db/schema';

const COOKIE = 'sg_session';
const MAX_AGE = 60 * 60 * 24 * 7; // ৭ দিন

export type Session = { uid: string; name: string; platform: boolean; mustChange: boolean };

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET কমপক্ষে ৩২ অক্ষরের হতে হবে');
  return new TextEncoder().encode(s);
}

/**
 * কুকিতে শুধু ব্যবহারকারীর আইডি আর "সেশন সংস্করণ" থাকে।
 * পাসওয়ার্ড বদলালে বা রিসেট হলে সংস্করণ বাড়ে — তখন পুরোনো সব ডিভাইস থেকে নিজে নিজে লগআউট হয়ে যায়।
 */
export async function createSession(uid: string, version: number) {
  const token = await new SignJWT({ uid, v: version })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

/** লগইন করা ব্যবহারকারী — প্রতিটি রিকোয়েস্টে ডেটাবেস থেকে যাচাই করা (একই রিকোয়েস্টে একবারই কোয়েরি) */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let uid: string, v: number;
  try {
    const { payload } = await jwtVerify(token, key());
    uid = String(payload.uid);
    v = Number(payload.v ?? 0);
  } catch {
    return null;
  }
  const u = await db.query.users.findFirst({ where: eq(users.id, uid) });
  if (!u || u.sessionVersion !== v) return null;
  return { uid: u.id, name: u.name, platform: u.isPlatformAdmin, mustChange: u.mustChangePassword };
});

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

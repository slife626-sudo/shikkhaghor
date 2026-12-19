/**
 * অনলাইন পেমেন্ট (SSLCommerz) — নেটওয়ার্ক ও ডেটাবেস ছাড়া অংশ, যাতে পরীক্ষা করা যায়।
 * scripts/test-gateway.ts
 */

export const sslHost = (sandbox: boolean) => (sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com');
export const SSL_INIT_PATH = '/gwprocess/v4/api.php';
export const SSL_VALIDATE_PATH = '/validator/api/validationserverAPI.php';

/** লেনদেন নম্বর — ইউনিক, অনুমান-অযোগ্য; গেটওয়ে ৩০ অক্ষর পর্যন্ত নেয় */
export function newTranId(now = Date.now(), rnd: () => number = Math.random) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 8; i++) r += A[Math.floor(rnd() * A.length)];
  return `SG${now.toString(36).toUpperCase()}${r}`.slice(0, 30);
}

export type ValidationResp = { status?: string; tran_id?: string; amount?: string | number; currency?: string; currency_type?: string; val_id?: string; card_type?: string; bank_tran_id?: string };

/**
 * গেটওয়ের যাচাই-উত্তর আমাদের লেনদেনের সাথে মেলে কি না।
 * success পাতায় ব্রাউজার যা পাঠায় তা বিশ্বাস করা হয় না — সার্ভার থেকে validator-এ জিজ্ঞেস করে এটা দেখা হয়।
 */
export function checkValidation(v: ValidationResp, row: { tranId: string; amount: number }): { ok: true } | { ok: false; reason: string } {
  const st = String(v.status ?? '').toUpperCase();
  if (st !== 'VALID' && st !== 'VALIDATED') return { ok: false, reason: `গেটওয়ে স্ট্যাটাস: ${st || 'অজানা'}` };
  if (v.tran_id !== row.tranId) return { ok: false, reason: 'লেনদেন নম্বর মেলেনি' };
  const cur = String(v.currency_type ?? v.currency ?? 'BDT').toUpperCase();
  if (cur !== 'BDT') return { ok: false, reason: `মুদ্রা ${cur}` };
  const amt = Number(v.amount);
  if (!Number.isFinite(amt) || Math.round(amt) < row.amount) return { ok: false, reason: `টাকা কম এসেছে (${v.amount})` };
  return { ok: true };
}

/** কার্ড/ওয়ালেটের ধরন থেকে রসিদের "মাধ্যম" */
export function methodOf(cardType?: string) {
  const t = String(cardType ?? '').toLowerCase();
  if (t.includes('bkash')) return 'বিকাশ (অনলাইন)';
  if (t.includes('nagad')) return 'নগদ (অনলাইন)';
  if (t.includes('rocket') || t.includes('dbbl')) return 'রকেট (অনলাইন)';
  if (t.includes('upay')) return 'উপায় (অনলাইন)';
  return 'অনলাইন (কার্ড/ব্যাংক)';
}

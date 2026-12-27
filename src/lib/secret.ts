import 'server-only';

/** সব স্বাক্ষরের চাবি। কোনো বিকল্প মান নেই: কোড সবার দেখার জন্য খোলা, তাই লেখা মান দিয়ে যে কেউ জাল স্বাক্ষর বানাতে পারত। */
export function authSecret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET কমপক্ষে ৩২ অক্ষরের হতে হবে');
  return s;
}

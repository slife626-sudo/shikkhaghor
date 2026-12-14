/**
 * ভাউচার ও বিলের লাইন (বিবরণ · পরিমাণ · টাকা) — ব্রাউজার ও সার্ভার দুদিকেই চলে।
 * পরীক্ষা: npx tsx scripts/test-fin-extra.ts
 */
export type Line = { label: string; qty: string; amount: number };

const BN = '০১২৩৪৫৬৭৮৯';
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

/** ফর্মের JSON থেকে পরিষ্কার লাইন: ফাঁকা লাইন বাদ, টাকা পূর্ণসংখ্যা ১…১০ কোটি, সর্বোচ্চ ৩০টি */
export function cleanLines(raw: unknown): Line[] {
  let list: unknown = raw;
  if (typeof raw === 'string') { try { list = JSON.parse(raw || '[]'); } catch { throw new Error('লাইনগুলো পড়া যায়নি'); } }
  if (!Array.isArray(list)) return [];
  const out: Line[] = [];
  for (const r of list.slice(0, 60)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const label = String(o.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const qty = String(o.qty ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
    const a = String(o.amount ?? '').trim();
    if (!label && !a) continue;
    const amount = Number(ascii(a).replace(/[,\s৳]/g, ''));
    if (!label) throw new Error('প্রতিটি লাইনে বিবরণ লিখুন');
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000_000) throw new Error(`"${label}" — টাকা সঠিক নয়`);
    out.push({ label, qty, amount });
    if (out.length >= 30) break;
  }
  return out;
}

export const linesTotal = (l: Line[]) => l.reduce((a, x) => a + x.amount, 0);

/** আলাদা লাইন রাখার দরকার আছে কি না — এক লাইন, পরিমাণ ছাড়া হলে সাধারণ ভাউচারই যথেষ্ট */
export const needsLines = (l: Line[]) => l.length > 1 || l.some((x) => x.qty);

/**
 * WhatsApp-এ পাঠানোর জন্য রসিদ/ভাউচার/বিলের সরল রূপ — ছবি আঁকা (ShareButtons) আর পাবলিক পাতা দুটোই এটা থেকে।
 * ব্রাউজার ও সার্ভার দুদিকেই চলে। পরীক্ষা: npx tsx scripts/test-fin-extra.ts
 */
export type ShareDoc = {
  title: string;
  org: string;
  orgLine: string;
  no: string;
  date: string;
  /** নাম, শ্রেণি, রোল… — [লেবেল, মান] */
  party: [string, string][];
  rows: { label: string; amount: string }[];
  totalLabel: string;
  total: string;
  words?: string;
  /** নিচের ছোট লাইন — যেমন "অবশিষ্ট বকেয়া: ৳১,২০০" */
  notes: string[];
  /** বাতিল হলে বড় করে লেখা */
  stamp?: string;
  color: string;
};

const BN = '০১২৩৪৫৬৭৮৯';
const ascii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

/** বাংলাদেশি মোবাইল → wa.me-র নম্বর (8801XXXXXXXXX); ঠিক না হলে null */
export function waNumber(phone: string | null | undefined) {
  if (!phone) return null;
  let d = ascii(phone).replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(2);
  if (d.startsWith('88')) d = d.slice(2);
  if (/^1\d{9}$/.test(d)) d = '0' + d;
  return /^01[3-9]\d{8}$/.test(d) ? '88' + d : null;
}

/** WhatsApp-এর বার্তা — ছবির সাথে বা ছবি ছাড়া (লিংকসহ) */
export function shareText(doc: ShareDoc, link?: string | null) {
  const who = doc.party[0] ? `${doc.party[0][0]}: ${doc.party[0][1]}` : '';
  return [
    `*${doc.org}*`,
    `${doc.title} — ${doc.no}`,
    who,
    `${doc.totalLabel}: ${doc.total}`,
    `তারিখ: ${doc.date}`,
    doc.stamp ? `⚠ ${doc.stamp}` : '',
    link ? `দেখুন / ডাউনলোড: ${link}` : '',
  ].filter(Boolean).join('\n');
}

/** ফাইলের নাম — শুধু অক্ষর, সংখ্যা, - */
export const docFileName = (doc: ShareDoc) => `${doc.title}-${doc.no}`.replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-').replace(/-+/g, '-').slice(0, 60) + '.png';

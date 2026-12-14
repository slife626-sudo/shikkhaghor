/**
 * লেনদেন সম্পাদনার সহায়ক — ডেটাবেস নেই, তাই আলাদাভাবে পরীক্ষা করা যায়: npx tsx scripts/test-fin-edit.ts
 */

export type Change = { field: string; from: string | number | null; to: string | number | null };

/** আগের ও নতুন মানের তুলনা — শুধু যেগুলো বদলেছে (অডিট লগে "কী থেকে কী" দেখানোর জন্য) */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>, labels: Partial<Record<keyof T, string>>): Change[] {
  const out: Change[] = [];
  for (const k of Object.keys(after) as (keyof T)[]) {
    const a = norm(before[k]), b = norm(after[k]);
    if (a !== b) out.push({ field: labels[k] ?? String(k), from: a, to: b });
  }
  return out;
}
const norm = (v: unknown): string | number | null => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return v;
  return String(v).trim() || null;
};

/** অডিট লগে এক লাইনে: "টাকা: ৫০০ → ৬০০; তারিখ: … → …" */
export function changeText(ch: Change[], money: string[] = ['টাকা']) {
  const f = (field: string, v: string | number | null) => (v === null ? '—' : money.includes(field) && typeof v === 'number' ? `৳${v}` : String(v));
  return ch.map((c) => `${c.field}: ${f(c.field, c.from)} → ${f(c.field, c.to)}`).join('; ');
}

/** বাতিলের কারণ — অন্তত ৩ অক্ষর, সর্বোচ্চ ২০০ */
export function cleanReason(r: unknown) {
  const s = String(r ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return s.length >= 3 ? s : null;
}

/** ফর্ম থেকে ফেরার ঠিকানা — শুধু নিজের সাইটের পথ (/ দিয়ে শুরু, // নয়) */
export function safeBack(v: unknown, fallback: string) {
  const s = String(v ?? '');
  return /^\/(?!\/)[^\s]*$/.test(s) && s.length < 300 ? s : fallback;
}

/** বাতিল রসিদ ফেরত আনা যাবে কি না: প্রতিটি ইনভয়েসে ততটুকু বকেয়া এখনো আছে কি না */
export function unvoidProblems(lines: { invoiceId: string; label: string; amount: number }[], inv: Map<string, { amount: number; paid: number }>) {
  const bad: string[] = [];
  for (const l of lines) {
    const i = inv.get(l.invoiceId);
    if (!i) bad.push(`${l.label} — ইনভয়েসটি আর নেই`);
    else if (i.amount - i.paid < l.amount) bad.push(`${l.label} — এখন বকেয়া ৳${Math.max(0, i.amount - i.paid)}, দরকার ৳${l.amount}`);
  }
  return bad;
}

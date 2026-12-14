import Link from 'next/link';
import { MIcon } from '@/components/MobileTabBar';
import type { QuickItem } from '@/lib/quick';

/** ড্যাশবোর্ডের দ্রুত কাজ — "ফি আদায়"-এ সরাসরি শিক্ষার্থী খোঁজা (নাম, রোল, আইডি বা মোবাইল) */
const TONES = [['#e3efe9', '#0f5b45'], ['#fdf1d8', '#7a4f00'], ['#e6ecfb', '#2346b8'], ['#f3e8f7', '#7a2e8f']];

export function QuickBar({ items, base }: { items: QuickItem[]; base: string }) {
  if (!items.length) return null;
  const fee = items.find((q) => q.key === 'fee');
  const rest = items.filter((q) => q.key !== 'fee');
  return (
    <section className="qb" aria-label="দ্রুত কাজ">
      {fee && (
        <form className="qb-fee" action={`${base}/students`}>
          <span className="qb-ic" style={{ background: TONES[1][0], color: TONES[1][1] }}><MIcon name="cash" /></span>
          <label style={{ flex: 1, minWidth: 0 }}>
            <b>ফি আদায়</b>
            <input type="hidden" name="pay" value="1" />
            <input name="q" placeholder="নাম, রোল, আইডি বা মোবাইল" aria-label="ফি আদায়ের জন্য শিক্ষার্থী খুঁজুন" />
          </label>
          <button className="btn p">খুঁজুন</button>
        </form>
      )}
      {rest.map((q) => (
        <Link key={q.key} href={base + q.path} className="qb-btn">
          <span className="qb-ic" style={{ background: TONES[q.tone % 4][0], color: TONES[q.tone % 4][1] }}><MIcon name={q.icon} /></span>
          {q.label}
        </Link>
      ))}
    </section>
  );
}

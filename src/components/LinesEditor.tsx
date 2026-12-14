'use client';
import { useState } from 'react';
import { bn } from '@/lib/format';

/**
 * ভাউচার / বিলের লাইন: বিবরণ · পরিমাণ (ঐচ্ছিক) · টাকা। মোট নিজে থেকে যোগ হয়।
 * ফর্মে দুটো লুকানো ঘর পাঠায়: lines (JSON) আর amount (মোট) — তাই এক লাইনের পুরোনো সার্ভার কোডও চলে।
 */
type Row = { label: string; qty: string; amount: string };
const toNum = (s: string) => {
  const n = Number(s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[,\s৳]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function LinesEditor({ initial, labelPlaceholder = 'যেমন: খাতা ১০টি, কলম…', single = 'টাকা' }: {
  initial?: { label: string; qty: string; amount: number }[]; labelPlaceholder?: string; single?: string;
}) {
  const [rows, setRows] = useState<Row[]>(() => (initial?.length ? initial.map((r) => ({ ...r, amount: String(r.amount) })) : [{ label: '', qty: '', amount: '' }]));
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((a, r) => a + toNum(r.amount), 0);
  const many = rows.length > 1;

  return (
    <div className="ln-ed" style={{ display: 'grid', gap: 6, gridColumn: '1 / -1' }}>
      <input type="hidden" name="lines" value={JSON.stringify(rows.filter((r) => r.label || r.amount).map((r) => ({ label: r.label, qty: r.qty, amount: r.amount })))} />
      <input type="hidden" name="amount" value={total || ''} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 7em 8em 2.4em', gap: 6, fontSize: 13, color: 'var(--mute)' }}>
        <span>বিবরণ</span><span>পরিমাণ</span><span>{single}</span><span />
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 7em 8em 2.4em', gap: 6, alignItems: 'center' }}>
          <input value={r.label} onChange={(e) => set(i, 'label', e.target.value)} placeholder={i === 0 ? labelPlaceholder : ''} aria-label={`লাইন ${bn(i + 1)} — বিবরণ`} required={i === 0} />
          <input value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} placeholder="ঐচ্ছিক" aria-label={`লাইন ${bn(i + 1)} — পরিমাণ`} />
          <input value={r.amount} onChange={(e) => set(i, 'amount', e.target.value)} inputMode="numeric" aria-label={`লাইন ${bn(i + 1)} — টাকা`} required={i === 0} />
          <button type="button" className="ib d" aria-label={`লাইন ${bn(i + 1)} বাদ দিন`} disabled={!many}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {rows.length < 30
          ? <button type="button" className="btn s" onClick={() => setRows([...rows, { label: '', qty: '', amount: '' }])}>+ আরেকটি লাইন</button>
          : <span />}
        <b>মোট: ৳{bn(total.toLocaleString('en-IN'))}</b>
      </div>
    </div>
  );
}

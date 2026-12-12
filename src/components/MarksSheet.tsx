'use client';
import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { bn } from '@/lib/format';
import { grade } from '@/lib/grading';

type Row = { id: string; roll: number; name: string; marks: number | null };

function Save({ disabled }: { disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className="btn p" disabled={pending || disabled}>{pending ? 'সেভ হচ্ছে…' : 'নম্বর সেভ করুন'}</button>;
}

/** নম্বর এন্ট্রি — লিখতে লিখতেই গ্রেড দেখায়; Enter চাপলে পরের ঘরে যায় */
export function MarksSheet({ action, rows, fullMarks, locked }: {
  action: (fd: FormData) => Promise<void>; rows: Row[]; fullMarks: number; locked?: boolean;
}) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.marks == null ? '' : String(r.marks)])));
  const filled = Object.values(v).filter((x) => x !== '').length;

  return (
    <form action={action}>
      <div className="scroll">
        <table>
          <thead><tr><th>রোল</th><th>নাম</th><th>প্রাপ্ত নম্বর (পূর্ণমান {bn(fullMarks)})</th><th>গ্রেড</th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const raw = v[r.id];
              const num = raw === '' ? null : Number(raw);
              const bad = num != null && (!Number.isInteger(num) || num < 0 || num > fullMarks);
              const g = num != null && !bad ? grade(num, fullMarks) : null;
              return (
                <tr key={r.id}>
                  <td>{bn(r.roll)}</td>
                  <td>{r.name}</td>
                  <td style={{ width: 160 }}>
                    <input
                      name={`m_${r.id}`} value={raw} inputMode="numeric" disabled={locked} aria-label={r.name} aria-invalid={bad}
                      data-i={i} style={bad ? { borderColor: 'var(--bad)' } : undefined}
                      onChange={(e) => setV({ ...v, [r.id]: e.target.value.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '') })}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        const next = (e.currentTarget.form?.querySelector(`input[data-i="${i + 1}"]`) as HTMLInputElement | null);
                        next?.focus();
                      }}
                    />
                  </td>
                  <td className={g?.point === 0 || bad ? 'bad' : ''}>{bad ? 'ভুল' : g ? g.letter : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <span className="sm mute" style={{ marginRight: 'auto' }}>{bn(filled)} / {bn(rows.length)} জনের নম্বর দেওয়া · ঘর ফাঁকা রাখলে "বাকি" ধরা হবে · ৩৩%-এর নিচে F</span>
        <Save disabled={locked} />
      </div>
    </form>
  );
}

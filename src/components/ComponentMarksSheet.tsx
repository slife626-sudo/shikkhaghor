'use client';
import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import type { GradeRule, SubjectComponent } from '@/db/schema-results';
import { bn } from '@/lib/format';
import { ruleForPct } from '@/lib/result-engine';

type Row = { id: string; roll: number; name: string; values: Record<string, string> };

function Buttons({ locked, canSubmit }: { locked?: boolean; canSubmit: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button className="btn" name="intent" value="save" disabled={pending || locked}>{pending ? 'সেভ হচ্ছে…' : 'সেভ করুন'}</button>
      {canSubmit && <button className="btn p" name="intent" value="submit" disabled={pending || locked}>সেভ ও জমা দিন</button>}
    </>
  );
}

const clean = (s: string) => {
  const a = s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim();
  if (/^(ab|a|অ)$/i.test(a)) return 'AB';
  return a.replace(/[^\d.]/g, '');
};

/**
 * অংশভিত্তিক নম্বর এন্ট্রি (CQ / MCQ / ব্যবহারিক) — লিখতে লিখতে মোট, পাস-ফেল ও গ্রেড দেখায়।
 * অনুপস্থিত হলে AB লিখুন। Enter চাপলে পরের ঘরে যায়।
 */
export function ComponentMarksSheet({ action, rows, comps, pass, scale, componentPass, locked, canSubmit }: {
  action: (fd: FormData) => Promise<void>; rows: Row[]; comps: SubjectComponent[]; pass: number; scale: GradeRule[];
  componentPass: boolean; locked?: boolean; canSubmit: boolean;
}) {
  const [v, setV] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(rows.map((r) => [r.id, { ...r.values }])));
  const full = comps.reduce((a, c) => a + c.full, 0);
  const multi = comps.length > 1;
  let filled = 0;

  return (
    <form action={action}>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>রোল</th><th>নাম</th>
              {comps.map((c) => <th key={c.key}>{c.label}<br /><small className="mute">পূর্ণমান {bn(c.full)}{multi && c.pass ? ` · পাস ${bn(c.pass)}` : ''}</small></th>)}
              {multi && <th className="r">মোট</th>}
              <th>গ্রেড</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const cur = v[r.id] ?? {};
              let total = 0, missing = false, bad = false, compFail = false, absentAll = true;
              for (const c of comps) {
                const raw = cur[c.key] ?? '';
                if (raw === 'AB') { if (c.pass > 0) compFail = true; continue; }
                absentAll = false;
                if (raw === '') { missing = true; continue; }
                const n = Number(raw);
                if (!Number.isFinite(n) || n < 0 || n > c.full) { bad = true; continue; }
                total += n;
                if (multi && componentPass && c.pass > 0 && n < c.pass) compFail = true;
              }
              if (!missing && !bad) filled++;
              const done = !missing && !bad;
              const passed = done && !absentAll && total >= pass && !compFail;
              const g = done ? (passed ? ruleForPct(scale, (total / full) * 100) : null) : null;
              return (
                <tr key={r.id}>
                  <td>{bn(r.roll)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{r.name}</td>
                  {comps.map((c, k) => {
                    const raw = cur[c.key] ?? '';
                    const n = Number(raw);
                    const cellBad = raw !== '' && raw !== 'AB' && (!Number.isFinite(n) || n < 0 || n > c.full);
                    const idx = i * comps.length + k;
                    return (
                      <td key={c.key} style={{ width: 110 }}>
                        <input
                          name={`v_${r.id}_${c.key}`} value={raw} inputMode="decimal" disabled={locked} aria-label={`${r.name} ${c.label}`}
                          aria-invalid={cellBad} data-i={idx} style={cellBad ? { borderColor: 'var(--bad)' } : raw === 'AB' ? { color: 'var(--bad)' } : undefined}
                          onChange={(e) => setV({ ...v, [r.id]: { ...cur, [c.key]: clean(e.target.value) } })}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            e.preventDefault();
                            // Enter = নিচের শিক্ষার্থীর একই ঘর
                            const next = e.currentTarget.form?.querySelector(`input[data-i="${idx + comps.length}"]`) as HTMLInputElement | null;
                            next?.focus();
                          }}
                        />
                      </td>
                    );
                  })}
                  {multi && <td className="r">{done ? bn(Math.round(total * 100) / 100) : '—'}</td>}
                  <td className={(done && !passed) || bad ? 'bad' : ''}>
                    {bad ? 'ভুল' : !done ? '—' : absentAll ? 'অনুপস্থিত' : passed ? g!.letter : compFail ? 'F (অংশে)' : 'F'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <span className="sm mute" style={{ marginRight: 'auto' }}>
          {bn(filled)} / {bn(rows.length)} জনের নম্বর সম্পূর্ণ · পাস নম্বর {bn(pass)} / {bn(full)} · অনুপস্থিত হলে AB লিখুন · ফাঁকা ঘর = বাকি
          {canSubmit ? ' · জমা দেওয়ার পর বদলাতে অ্যাডমিনকে খুলে দিতে হবে' : ''}
        </span>
        <Buttons locked={locked} canSubmit={canSubmit} />
      </div>
    </form>
  );
}

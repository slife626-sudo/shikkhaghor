'use client';
import { useState } from 'react';
import type { GradeRule } from '@/db/schema-results';
import { SCALE_PRESETS } from '@/lib/result-engine';
import './result-settings.css';

type Row = { min: string; letter: string; point: string };
const BN = '০১২৩৪৫৬৭৮৯';
const bn = (x: string | number) => String(x).replace(/\d/g, (d) => BN[+d]);
const toRows = (s: GradeRule[]) => [...s].sort((a, b) => b.min - a.min).map((r) => ({ min: String(r.min), letter: r.letter, point: String(r.point) }));

/**
 * গ্রেড স্কেল: তৈরি স্কেল বাছাই করলে টেবিলে শুধু দেখায়, "নিজের মতো" বাছলে প্রতিটি সারি বদলানো যায়।
 * সার্ভারে আগের মতোই যায় — preset আর scale (প্রতি লাইনে "সর্বনিম্ন% গ্রেড পয়েন্ট")।
 */
export function GradeScaleEditor({ preset, scale, locked }: { preset: string; scale: GradeRule[]; locked: boolean }) {
  const [key, setKey] = useState(preset);
  const [rows, setRows] = useState<Row[]>(toRows(scale));
  const custom = key === '';
  const shown = custom ? rows : toRows(SCALE_PRESETS[key]?.scale ?? scale);
  const edit = !locked && custom;

  const set = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const sorted = [...shown].sort((a, b) => Number(b.min) - Number(a.min));
  const upper = (i: number) => {
    // এই গ্রেডের ওপরের সীমা = আগের (বড়) গ্রেডের সর্বনিম্ন − ১
    const me = Number(shown[i].min);
    const above = sorted.filter((r) => Number(r.min) > me).map((r) => Number(r.min));
    return above.length ? Math.min(...above) - 1 : 100;
  };

  return (
    <div className="gs">
      <input type="hidden" name="preset" value={key} />
      <input type="hidden" name="scale" value={rows.filter((r) => r.min !== '' || r.letter || r.point !== '').map((r) => `${r.min} ${r.letter.trim()} ${r.point}`).join('\n')} />
      <label className="lb">গ্রেড স্কেল
        <select value={key} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
          const v = e.target.value;
          if (v === '' && key !== '') setRows(toRows(SCALE_PRESETS[key]?.scale ?? scale)); // তৈরি স্কেল থেকে শুরু করে বদলানো
          setKey(v);
        }} disabled={locked}>
          {Object.entries(SCALE_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          <option value="">নিজের মতো স্কেল</option>
        </select>
      </label>
      <table className="gs-t">
        <thead><tr><th>নম্বরের সীমা (%)</th><th>গ্রেড</th><th>গ্রেড পয়েন্ট</th>{edit && <th />}</tr></thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i}>
              <td>
                {edit
                  ? <span className="gs-range"><input value={r.min} inputMode="decimal" aria-label="সর্বনিম্ন %" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'min', e.target.value)} /> <span className="mute">থেকে {r.min === '' ? '—' : bn(upper(i))}</span></span>
                  : <>{bn(r.min)} – {bn(upper(i))}</>}
              </td>
              <td>{edit ? <input value={r.letter} aria-label="গ্রেড" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'letter', e.target.value)} /> : <span className={`gs-g${Number(r.point) === 0 ? ' f' : ''}`}>{r.letter}</span>}</td>
              <td>{edit ? <input value={r.point} inputMode="decimal" aria-label="পয়েন্ট" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'point', e.target.value)} /> : bn(Number(r.point).toFixed(2))}</td>
              {edit && <td><button type="button" className="btn s d" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} disabled={rows.length <= 2} aria-label="সারি মুছুন">✕</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
      {edit && <button type="button" className="btn s" onClick={() => setRows((x) => [...x, { min: '', letter: '', point: '' }])}>+ নতুন গ্রেড</button>}
      {!custom && !locked && <p className="sm mute" style={{ margin: 0 }}>বদলাতে চাইলে ওপর থেকে "নিজের মতো স্কেল" বাছুন — এই স্কেল দিয়েই শুরু হবে।</p>}
    </div>
  );
}

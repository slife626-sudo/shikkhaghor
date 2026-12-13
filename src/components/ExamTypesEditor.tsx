'use client';
import { useState } from 'react';
import type { ExamType } from '@/lib/config';
import './result-settings.css';
import './config.css';

/** পরীক্ষার ধরনের তালিকা: চালু/বন্ধ, নাম, বারবার হয় কি না, ফলাফল কেন্দ্র — ক্রম বদলানো, যোগ, মোছা */
export function ExamTypesEditor({ initial, used }: { initial: ExamType[]; used: Record<string, number> }) {
  const [rows, setRows] = useState<ExamType[]>(initial);
  const set = (i: number, patch: Partial<ExamType>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => setRows((r) => {
    const j = i + d;
    if (j < 0 || j >= r.length) return r;
    const n = [...r]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  const add = () => setRows((r) => {
    let k = r.length + 1; while (r.some((x) => x.key === 'x' + k)) k++;
    return [...r, { key: 'x' + k, name: '', on: true, repeat: false, advanced: false }];
  });
  return (
    <div className="cf-types">
      <input type="hidden" name="types" value={JSON.stringify(rows)} />
      <div className="cf-tt">
        <div className="cf-tr cf-th"><span>চালু</span><span>পরীক্ষার ধরনের নাম</span><span title="বছরে একাধিকবার — নামের শেষে ক্রমিক বসে">বারবার হয়</span><span title="তৈরির সময় ফলাফল কেন্দ্র চালু হবে">ফলাফল কেন্দ্র</span><span /></div>
        {rows.map((t, i) => (
          <div key={t.key} className={`cf-tr${t.on ? '' : ' off'}`}>
            <label className="rs-switch" aria-label="চালু"><input type="checkbox" checked={t.on} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { on: e.target.checked })} /></label>
            <span className="cf-name">
              <input value={t.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { name: e.target.value })} placeholder="যেমন মাসিক পরীক্ষা" maxLength={60} aria-label="নাম" />
              {used[t.key] ? <small>{String(used[t.key]).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[+d])}টি পরীক্ষা</small> : null}
            </span>
            <label className="cf-chk"><input type="checkbox" checked={t.repeat} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { repeat: e.target.checked })} /><span className="cf-m">বারবার হয়</span></label>
            <label className="cf-chk"><input type="checkbox" checked={t.advanced} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, { advanced: e.target.checked })} /><span className="cf-m">ফলাফল কেন্দ্র</span></label>
            <span className="cf-act">
              <button type="button" className="btn s" onClick={() => move(i, -1)} disabled={i === 0} aria-label="ওপরে">↑</button>
              <button type="button" className="btn s" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="নিচে">↓</button>
              <button type="button" className="btn s d" onClick={() => setRows((r) => r.filter((_, j) => j !== i))} disabled={!!used[t.key] || rows.length <= 1}
                title={used[t.key] ? 'এই ধরনের পরীক্ষা আছে — মোছা যাবে না, বন্ধ করে রাখুন' : 'মুছুন'} aria-label="মুছুন">✕</button>
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="btn s" onClick={add} style={{ justifySelf: 'start' }}>+ নতুন ধরন</button>
    </div>
  );
}

'use client';
import { useEffect, useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { bn } from '@/lib/format';

type Row = { id: string; roll: number; name: string; status: 'P' | 'A' | 'L' | null; monthPct: number | null };
const OPTS = [['P', 'উ', 'উপস্থিত'], ['A', 'অ', 'অনুপস্থিত'], ['L', 'দে', 'দেরিতে']] as const;
const COLOR = { P: 'var(--ok)', A: 'var(--bad)', L: 'var(--warn)' } as const;
/** মোবাইলে ট্যাপ করলে পরের অবস্থা: উপস্থিত → অনুপস্থিত → দেরিতে → উপস্থিত */
const NEXT: Record<string, 'P' | 'A' | 'L'> = { '': 'P', P: 'A', A: 'L', L: 'P' };
const LABEL: Record<string, string> = { '': 'বাকি', P: 'উপস্থিত', A: 'অনুপস্থিত', L: 'দেরিতে' };

function Save({ missing }: { missing: number }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn p" disabled={pending || missing > 0}>
      {pending ? 'সেভ হচ্ছে…' : missing ? `আরও ${bn(missing)} জন বাকি` : 'হাজিরা সেভ করুন'}
    </button>
  );
}

/** হাজিরা খাতা — মোবাইলেও বড় বোতাম, একবারে সবাই উপস্থিত, সংখ্যা সাথে সাথে হালনাগাদ */
export function AttendanceSheet({ action, rows, readOnly, mobile }: { action: (fd: FormData) => Promise<void>; rows: Row[]; readOnly?: boolean; mobile?: boolean }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, r.status ?? ''])));
  const count = useMemo(() => {
    const c = { P: 0, A: 0, L: 0, '': 0 } as Record<string, number>;
    Object.values(v).forEach((x) => c[x]++);
    return c;
  }, [v]);
  const allPresent = () => setV(Object.fromEntries(rows.map((r) => [r.id, 'P'])));

  // মোবাইলে নতুন দিনের হাজিরায় সবাই শুরুতে "উপস্থিত" — শিক্ষক শুধু অনুপস্থিতদের ট্যাপ করবেন
  useEffect(() => {
    if (!mobile || readOnly || rows.some((r) => r.status)) return;
    if (window.matchMedia('(max-width: 760px)').matches) allPresent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form action={action}>
      {mobile && (
        <div className="ma-m ma-att">
          <div className="sum">
            <div className="s-p"><span>উপস্থিত</span><b>{bn(count.P)}</b></div>
            <div className="s-a"><span>অনুপস্থিত</span><b>{bn(count.A)}</b></div>
            <div className="s-l"><span>দেরিতে</span><b>{bn(count.L)}</b></div>
            {count[''] > 0 && <div className="s-n"><span>বাকি</span><b>{bn(count[''])}</b></div>}
          </div>
          {!readOnly && (
            <p className="hint">{count[''] ? 'যাদের হাজিরা বাকি, তাদের নামে ট্যাপ করুন — অথবা নিচে "সবাই উপস্থিত"।' : 'সবাই শুরুতে উপস্থিত। শুধু অনুপস্থিত বা দেরিতে আসাদের নামে ট্যাপ করুন।'}</p>
          )}
          <div className="rows">
            {rows.map((r) => {
              const st = v[r.id] ?? '';
              return (
                <button key={r.id} type="button" className={'rw ' + (st || 'N')} disabled={readOnly}
                  aria-label={`রোল ${bn(r.roll)}, ${r.name}: ${LABEL[st]}${readOnly ? '' : '। বদলাতে ট্যাপ করুন'}`}
                  onClick={() => setV({ ...v, [r.id]: NEXT[st] })}>
                  <span className="rl">{bn(r.roll)}</span>
                  <span className="nm">{r.name}{r.monthPct != null && <small className={r.monthPct < 75 ? 'bad' : undefined}>এ মাসে {bn(r.monthPct)}%</small>}</span>
                  <span className="pl">{LABEL[st]}</span>
                </button>
              );
            })}
          </div>
          {!readOnly && (
            <div className="save">
              <button type="button" className="all" onClick={allPresent}>সবাই উপস্থিত</button>
              <Save missing={count['']} />
            </div>
          )}
        </div>
      )}
      <div className={mobile ? 'ma-d' : undefined}>
      <div className="tiles" style={{ marginBottom: 14 }}>
        <div className="tile"><span>উপস্থিত</span><b className="ok">{bn(count.P)}</b></div>
        <div className="tile"><span>অনুপস্থিত</span><b className="bad">{bn(count.A)}</b></div>
        <div className="tile"><span>দেরিতে</span><b className="warn">{bn(count.L)}</b></div>
        <div className="tile"><span>বাকি</span><b>{bn(count[''])}</b></div>
      </div>
      {!readOnly && (
        <div className="row" style={{ marginBottom: 10 }}>
          <button type="button" className="btn" onClick={allPresent}>সবাই উপস্থিত</button>
          <span className="sm mute" style={{ flex: '1 1 200px' }}>প্রথমে "সবাই উপস্থিত" চেপে শুধু অনুপস্থিতদের বদলে দিলে দ্রুত হয়।</span>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead><tr><th>রোল</th><th>নাম</th><th>হাজিরা</th><th className="r">এ মাসে</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{bn(r.roll)}</td>
                <td>{r.name}</td>
                <td>
                  <input type="hidden" name={`s_${r.id}`} value={v[r.id]} />
                  <span role="radiogroup" aria-label={r.name} style={{ display: 'inline-flex', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
                    {OPTS.map(([k, short, long]) => {
                      const on = v[r.id] === k;
                      return (
                        <button key={k} type="button" role="radio" aria-checked={on} aria-label={long} title={long} disabled={readOnly}
                          onClick={() => setV({ ...v, [r.id]: k })}
                          style={{ minWidth: 44, minHeight: 40, border: 0, cursor: readOnly ? 'default' : 'pointer', fontWeight: 600, background: on ? COLOR[k] : 'var(--card)', color: on ? '#fff' : 'inherit' }}>
                          {short}
                        </button>
                      );
                    })}
                  </span>
                </td>
                <td className={'r ' + (r.monthPct != null && r.monthPct < 75 ? 'bad' : '')}>{r.monthPct == null ? '—' : `${bn(r.monthPct)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sm mute">উ = উপস্থিত, অ = অনুপস্থিত, দে = দেরিতে (উপস্থিত হিসেবে গোনা হয়)। মাসিক হার ৭৫%-এর নিচে লাল।</p>
      {!readOnly && <div className="actions"><Save missing={count['']} /></div>}
      </div>
    </form>
  );
}

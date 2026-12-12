import { bn, bnDate } from '@/lib/format';

const QUALITY = { excellent: 'খুব ভালো', good: 'ভালো', fair: 'মোটামুটি', weak: 'দুর্বল' } as const;
type Log = { id: string; date: string; sabak: string | null; sabqi: string | null; amukhta: string | null; parasDone: number; quality: keyof typeof QUALITY | null };

/** হিফজের অগ্রগতি আর দৈনিক খাতা — অ্যাডমিন প্যানেল ও অভিভাবক পোর্টালে */
export function HifzHistory({ logs }: { logs: Log[] }) {
  const done = logs[0]?.parasDone ?? 0;
  return (
    <div>
      <div className="hd"><h2 style={{ margin: 0 }}>হিফজের অগ্রগতি</h2><b>{bn(done)} / ৩০ পারা</b></div>
      <div className="progress" style={{ height: 14, marginBottom: 14 }}><i style={{ width: `${(done / 30) * 100}%`, background: done >= 30 ? 'var(--ok)' : undefined }} /></div>
      {logs.length ? (
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>তারিখ</th><th>সবক</th><th>সাবকি</th><th>আমুখতা</th><th>মান</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td data-l="তারিখ">{bnDate(l.date)}</td>
                  <td data-l="সবক">{l.sabak ?? '—'}</td>
                  <td data-l="সাবকি">{l.sabqi ?? '—'}</td>
                  <td data-l="আমুখতা">{l.amukhta ?? '—'}</td>
                  <td data-l="মান" className={l.quality === 'weak' ? 'bad' : ''}>{l.quality ? QUALITY[l.quality] : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="mute">এখনো কোনো সবক লেখা হয়নি।</p>}
    </div>
  );
}

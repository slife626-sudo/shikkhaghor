'use client';
import { useState } from 'react';
import { registerDrive } from '@/lib/file-actions';

type Meta = { id: string; name: string };

/** XHR দিয়ে PUT — যাতে আপলোডের অগ্রগতি (%) দেখানো যায় */
function put(url: string, file: File, onProgress: (p: number) => void) {
  return new Promise<Meta>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('Content-Type', file.type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve(JSON.parse(x.responseText)) : reject(new Error('Drive ' + x.status)));
    x.onerror = () => reject(new Error('network'));
    x.send(file);
  });
}

/**
 * PDF আপলোড → Google Drive (প্রতিষ্ঠানের ফোল্ডারে)।
 * ব্যবহারকারী শুধু "PDF যুক্ত করুন" দেখেন — Google-এর কোনো পাতা, লগইন বা লিংক তাঁর সামনে আসে না।
 */
export function PdfUpload({ slug, name, isPublic = true }: { slug: string; name: string; isPublic?: boolean }) {
  const [file, setFile] = useState<Meta | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr(''); setFile(null);
    if (f.type !== 'application/pdf') { setErr('শুধু PDF ফাইল দেওয়া যাবে'); return; }
    if (f.size > 50 * 1024 * 1024) { setErr('৫০ MB-এর বেশি বড় PDF দেওয়া যাবে না'); return; }
    setPct(0);
    try {
      let meta: Meta;
      try {
        // ১) সার্ভার থেকে এককালীন আপলোড URL নিয়ে ব্রাউজার থেকে সরাসরি Google-এ
        const s = await fetch('/api/drive/session', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, name: f.name, size: f.size, mime: f.type }),
        });
        const j = await s.json();
        if (!s.ok) throw new Error(j.error ?? 'session');
        meta = await put(j.uploadUrl, f, setPct);
      } catch (first) {
        // ২) বিকল্প: ছোট ফাইল সার্ভারের মাধ্যমে
        if (f.size > 4 * 1024 * 1024) throw first;
        const fd = new FormData(); fd.set('slug', slug); fd.set('file', f);
        const r = await fetch('/api/drive/upload', { method: 'POST', body: fd });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? 'আপলোড হয়নি');
        meta = j;
      }
      const rec = await registerDrive(slug, meta.id, isPublic);
      setFile(rec); setPct(null);
    } catch (e2) {
      setPct(null);
      setErr(e2 instanceof Error && e2.message !== 'network' ? e2.message : 'আপলোড হয়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন');
    }
  }

  return (
    <div className="lb">
      PDF সংযুক্তি
      <input type="file" accept="application/pdf" onChange={onPick} disabled={pct !== null} />
      {pct !== null && <div className="progress" aria-label="আপলোড"><i style={{ width: `${pct}%` }} /></div>}
      {file && <span className="sm ok">যুক্ত হয়েছে: {file.name}</span>}
      {err && <span className="sm bad">{err}</span>}
      <input type="hidden" name={name} value={file?.id ?? ''} />
    </div>
  );
}

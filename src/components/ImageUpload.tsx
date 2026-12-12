'use client';
import { upload } from '@vercel/blob/client';
import { useState } from 'react';
import { registerBlob } from '@/lib/file-actions';

/** ছবি ছোট করে (সর্বোচ্চ ৮০০px, WebP) — Blob-এর জায়গা আর ডেটা দুটোই বাঁচে */
async function shrink(file: File, max = 800): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('ছবি রূপান্তর হয়নি'))), 'image/webp', 0.82));
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' });
}

/**
 * ফর্মের ভেতরে বসানোর মতো ছবি আপলোডার। আপলোড শেষে ফাইলের আইডি hidden input-এ বসে,
 * তারপর ফর্ম সাবমিট হলে সার্ভার সেই আইডি পায়।
 */
export function ImageUpload({ slug, name, label, initialUrl, institutionId }: {
  slug: string; name: string; label: string; initialUrl?: string | null; institutionId: string;
}) {
  const [url, setUrl] = useState(initialUrl ?? '');
  const [id, setId] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setState('busy'); setMsg('');
    try {
      const small = await shrink(f);
      // প্রতিটি প্রতিষ্ঠানের ছবি তার নিজের ফোল্ডারে (সার্ভারও এটা যাচাই করে)
      const b = await upload(`${institutionId}/images/${small.name}`, small, { access: 'public', handleUploadUrl: '/api/blob', clientPayload: slug });
      const rec = await registerBlob(slug, { url: b.url, pathname: b.pathname, contentType: b.contentType, size: small.size, name: f.name });
      setUrl(rec.url ?? b.url); setId(rec.id); setState('idle');
    } catch (err) {
      setState('error'); setMsg(err instanceof Error ? err.message : 'আপলোড হয়নি');
    }
  }

  return (
    <div className="lb">
      {label}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div className="av" style={{ width: 72, height: 72, borderRadius: 12 }}>{url ? <img src={url} alt="" /> : '—'}</div>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} disabled={state === 'busy'} />
      </div>
      <input type="hidden" name={name} value={id} />
      {state === 'busy' && <span className="sm">আপলোড হচ্ছে…</span>}
      {state === 'error' && <span className="sm bad">{msg}</span>}
    </div>
  );
}

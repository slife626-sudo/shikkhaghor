'use client';
import { useState } from 'react';
import { docFileName, shareText, type ShareDoc } from '@/lib/share-doc';

/**
 * রসিদ / ভাউচার / বিল — ছবি বানিয়ে WhatsApp-এ পাঠানো।
 * ছবি আঁকা হয় ব্রাউজারের canvas-এ, তাই বাংলা যুক্তাক্ষর ও কার-চিহ্ন ঠিক থাকে (সার্ভারে ছবি বানালে ভাঙে)।
 * - মোবাইলে "ছবি শেয়ার" → ফোনের শেয়ার তালিকা থেকে WhatsApp বেছে নিন (ছবি + বার্তা একসাথে)।
 * - নম্বর জানা থাকলে "নম্বরে WhatsApp" → সরাসরি সেই নম্বরের চ্যাট খোলে, বার্তায় রসিদ দেখার লিংক থাকে।
 * - কম্পিউটারে ছবি শেয়ার না চললে ছবিটা নেমে যায়, আর WhatsApp খোলে — ছবিটা টেনে চ্যাটে দিন।
 */
const W = 900, PAD = 48;

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/); const out: string[] = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

/** দুইবার চলে: প্রথমবার উচ্চতা মাপে, দ্বিতীয়বার আঁকে */
function paint(ctx: CanvasRenderingContext2D, d: ShareDoc, font: string, draw: boolean) {
  const f = (size: number, bold = false) => { ctx.font = `${bold ? 700 : 400} ${size}px ${font}`; };
  const text = (s: string, x: number, y: number, align: CanvasTextAlign = 'left', color = '#14201b') => {
    if (!draw) return; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
  };
  let y = 0;
  // ওপরের রঙিন অংশ
  f(34, true); const orgLines = wrap(ctx, d.org, W - PAD * 2);
  const head = 40 + orgLines.length * 44 + (d.orgLine ? 34 : 0) + 18;
  if (draw) { ctx.fillStyle = d.color; ctx.fillRect(0, 0, W, head); }
  y = 40;
  for (const l of orgLines) { y += 38; text(l, W / 2, y, 'center', '#fff'); y += 6; }
  if (d.orgLine) { f(20); y += 30; text(d.orgLine, W / 2, y, 'center', '#ffffffd9'); }
  y = head + 52;
  f(30, true); text(d.title, W / 2, y, 'center', d.color);
  y += 44;
  f(21); text(`নং: ${d.no}`, PAD, y); text(`তারিখ: ${d.date}`, W - PAD, y, 'right');
  y += 18;
  if (draw) { ctx.fillStyle = '#e3e8e4'; ctx.fillRect(PAD, y, W - PAD * 2, 2); }
  y += 14;
  for (const [k, v] of d.party) {
    f(22); const lines = wrap(ctx, `${k}: ${v}`, W - PAD * 2);
    for (const l of lines) { y += 34; text(l, PAD, y, 'left', '#3c4a44'); }
  }
  // টেবিল
  y += 26;
  if (draw) { ctx.fillStyle = '#f2f5f3'; ctx.fillRect(PAD, y, W - PAD * 2, 46); }
  f(20, true); text('বিবরণ', PAD + 16, y + 31, 'left', '#56635d'); text('টাকা', W - PAD - 16, y + 31, 'right', '#56635d');
  y += 46;
  for (const r of d.rows) {
    f(22); const lines = wrap(ctx, r.label, W - PAD * 2 - 220);
    const h = 18 + lines.length * 32;
    lines.forEach((l, i) => text(l, PAD + 16, y + 34 + i * 32));
    text(r.amount, W - PAD - 16, y + 34, 'right');
    y += h;
    if (draw) { ctx.fillStyle = '#eef1ee'; ctx.fillRect(PAD, y, W - PAD * 2, 1); }
  }
  y += 50;
  f(26, true); text(d.totalLabel, PAD + 16, y); text(d.total, W - PAD - 16, y, 'right', d.color);
  if (d.words) { f(19); for (const l of wrap(ctx, `কথায়: ${d.words}`, W - PAD * 2)) { y += 34; text(l, PAD + 16, y, 'left', '#56635d'); } }
  for (const n of d.notes) { f(20); for (const l of wrap(ctx, n, W - PAD * 2)) { y += 34; text(l, PAD + 16, y, 'left', '#3c4a44'); } }
  y += 50;
  f(16); text('কম্পিউটারে তৈরি — সই ছাড়াই বৈধ', W / 2, y, 'center', '#8a958f');
  y += 34;
  if (draw && d.stamp) {
    ctx.save(); ctx.translate(W / 2, y / 2); ctx.rotate(-0.2); f(110, true);
    ctx.fillStyle = 'rgba(200,0,0,.28)'; ctx.textAlign = 'center'; ctx.fillText(d.stamp, 0, 30); ctx.restore();
  }
  return y;
}

async function makeImage(d: ShareDoc): Promise<File> {
  await document.fonts?.ready;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const c = document.createElement('canvas');
  const scale = 2; c.width = W * scale;
  const m = c.getContext('2d')!;
  const h = paint(m, d, font, false);
  c.height = Math.ceil(h * scale);
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, h);
  ctx.textBaseline = 'alphabetic';
  paint(ctx, d, font, true);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('ছবি তৈরি হয়নি'))), 'image/png'));
  return new File([blob], docFileName(d), { type: 'image/png' });
}

function download(file: File) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function ShareButtons({ doc, phone, link, label = 'WhatsApp-এ পাঠান' }: { doc: ShareDoc; phone?: string | null; link?: string | null; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const text = shareText(doc, link);

  async function shareImage() {
    setBusy(true); setMsg('');
    try {
      const file = await makeImage(doc);
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text });
      } else {
        download(file);
        window.open(phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
        setMsg('ছবিটা নেমে গেছে — খোলা WhatsApp চ্যাটে ছবিটা টেনে দিন বা সংযুক্ত করুন।');
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setMsg('ছবি পাঠানো যায়নি — আবার চেষ্টা করুন');
    } finally { setBusy(false); }
  }
  async function saveImage() {
    setBusy(true); setMsg('');
    try { download(await makeImage(doc)); } catch { setMsg('ছবি তৈরি হয়নি'); } finally { setBusy(false); }
  }

  return (
    <span className="noprint" style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <button type="button" className="btn" onClick={shareImage} disabled={busy} style={{ background: '#1f9d55', borderColor: '#1f9d55', color: '#fff' }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z" /></svg>
        {busy ? 'তৈরি হচ্ছে…' : label}
      </button>
      {phone && (
        <a className="btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          নম্বরে WhatsApp ({phone.slice(2)})
        </a>
      )}
      <button type="button" className="btn" onClick={saveImage} disabled={busy}>ছবি নামান</button>
      {msg && <small className="mute" role="status" style={{ flexBasis: '100%' }}>{msg}</small>}
    </span>
  );
}

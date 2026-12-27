'use client';
import { useEffect, useRef, useState } from 'react';

type PDFDoc = { numPages: number; getPage: (n: number) => Promise<any>; destroy: () => void };

/**
 * নিজস্ব PDF ভিউয়ার (pdf.js) — Google Drive-এর প্রিভিউ নয়।
 * পাতাগুলো স্ক্রলে চোখের সামনে এলে তবেই আঁকা হয়, তাই বড় PDF-ও দ্রুত খোলে।
 * legacy সংস্করণ, যাতে পুরোনো মোবাইলের ব্রাউজারেও চলে (worker-ও একই — scripts/copy-pdf-worker.mjs)।
 * মোবাইল ব্রাউজারেও একইভাবে দেখায় (অনেক ফোনে iframe-এ PDF খোলে না, ডাউনলোড হয়ে যায়)।
 */
export function PdfViewer({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDoc | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [zoom, setZoom] = useState(1);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    let loaded: PDFDoc | null = null;
    (async () => {
      try {
        const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as typeof import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        loaded = (await pdfjs.getDocument({ url: src, rangeChunkSize: 262144, disableAutoFetch: true }).promise) as unknown as PDFDoc;
        const p1 = await loaded.getPage(1);
        const v = p1.getViewport({ scale: 1 });
        if (alive) { setRatio(v.height / v.width); setDoc(loaded); }
      } catch {
        if (alive) setErr('PDF খোলা যায়নি');
      }
    })();
    return () => { alive = false; loaded?.destroy(); };
  }, [src]);

  if (err) return <p className="alert bad">{err} — <a href={`${src}?dl=1`}>ডাউনলোড করে দেখুন</a></p>;
  if (!doc) return <p className="empty">লোড হচ্ছে…</p>;

  return (
    <div>
      <div className="row noprint" style={{ justifyContent: 'center', marginBottom: 12 }}>
        <button className="btn s" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} aria-label="ছোট করুন">−</button>
        <span className="sm" style={{ flex: 'none' }}>{Math.round(zoom * 100)}%</span>
        <button className="btn s" onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))} aria-label="বড় করুন">+</button>
        <a className="btn s" href={`${src}?dl=1`}>ডাউনলোড</a>
      </div>
      <div ref={box} style={{ display: 'grid', gap: 12, justifyItems: 'center', overflowX: 'auto' }}>
        {Array.from({ length: doc.numPages }, (_, i) => (
          <Page key={i} doc={doc} n={i + 1} ratio={ratio} zoom={zoom} />
        ))}
      </div>
    </div>
  );
}

function Page({ doc, n, ratio, zoom }: { doc: PDFDoc; n: number; ratio: number; zoom: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvas.current || !wrap.current) return;
    let task: { cancel: () => void } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      const width = wrap.current!.clientWidth;
      const base = page.getViewport({ scale: 1 });
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      const c = canvas.current!;
      c.width = vp.width; c.height = vp.height;
      task = page.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c });
      await (task as any).promise.catch(() => {});
    })();
    return () => task?.cancel();
  }, [visible, doc, n, zoom]);

  const w = `min(100%, ${Math.round(860 * zoom)}px)`;
  return (
    <div ref={wrap} style={{ width: zoom > 1 ? `${Math.round(860 * zoom)}px` : w, maxWidth: zoom > 1 ? 'none' : '100%', aspectRatio: `1 / ${ratio}`, background: '#fff', boxShadow: '0 1px 6px #0002' }}>
      <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} aria-label={`পৃষ্ঠা ${n}`} />
    </div>
  );
}

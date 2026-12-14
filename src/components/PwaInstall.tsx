'use client';
import { useEffect, useState } from 'react';
import './app-shell.css';

/**
 * PWA: সার্ভিস ওয়ার্কার চালু + "হোম স্ক্রিনে যোগ করুন" বার্তা।
 * Android/Chrome: ব্রাউজারের নিজের ইনস্টল ডায়ালগ খোলে। iPhone (Safari): কীভাবে যোগ করবেন তা দেখায়।
 * ইতিমধ্যে অ্যাপ হিসেবে খোলা থাকলে, বা "এখন না" চাপলে ১৪ দিন কিছু দেখায় না। শুধু মোবাইলে (৭৬০px-এর নিচে)।
 */
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = 'sg-install-later';

export function PwaInstall({ sw, prompt, name, logo, mark }: {
  sw: boolean; prompt: boolean; name: string; logo?: string; mark: string;
}) {
  const [host, setHost] = useState('');
  const [evt, setEvt] = useState<BIP | null>(null);
  const [ios, setIos] = useState(false);
  const [bar, setBar] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    setHost(window.location.host);
    if ('serviceWorker' in navigator) {
      if (sw) navigator.serviceWorker.register('/sw.js').catch(() => {});
      // কনফিগারেশনে PWA বন্ধ করলে আগের সার্ভিস ওয়ার্কারও সরিয়ে দেয়
      else navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    }
    if (!prompt) return;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    let later = 0;
    try { later = Number(localStorage.getItem(KEY) || 0); } catch { /* প্রাইভেট মোড */ }
    if (later && Date.now() - later < 14 * 86400000) return;

    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos) { setIos(true); const t = setTimeout(() => setBar(true), 2500); return () => clearTimeout(t); }

    const on = (e: Event) => { e.preventDefault(); setEvt(e as BIP); setBar(true); };
    const done = () => { setBar(false); setSheet(false); };
    window.addEventListener('beforeinstallprompt', on);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, [sw, prompt]);

  const later = () => {
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* */ }
    setBar(false); setSheet(false);
  };
  const install = async () => {
    if (!evt) { later(); return; }
    await evt.prompt();
    const r = await evt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    setEvt(null); setSheet(false); setBar(false);
    if (r.outcome !== 'accepted') later();
  };

  if (!prompt || (!bar && !sheet)) return null;
  const Logo = ({ big }: { big?: boolean }) => (
    <span className={big ? 'ma-ilogo big' : 'ma-ilogo'}>{logo ? <img src={logo} alt="" /> : mark}</span>
  );
  const Tick = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;

  return (
    <>
      {bar && !sheet && (
        <div className="ma-install" role="region" aria-label="অ্যাপ ইনস্টল">
          <span className="t">অ্যাপের মতো ব্যবহার করতে হোম স্ক্রিনে যোগ করুন</span>
          <button type="button" className="go" onClick={() => setSheet(true)}>ইনস্টল</button>
          <button type="button" className="x" aria-label="বন্ধ করুন" onClick={later}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}
      {sheet && (
        <div className="ma-sheet-wrap" onClick={() => setSheet(false)}>
          <div className="ma-sheet ma-isheet" role="dialog" aria-modal="true" aria-label="হোম স্ক্রিনে যোগ করুন" onClick={(e) => e.stopPropagation()}>
            <span className="grip" aria-hidden="true" />
            <div className="who"><Logo big /><div><h2>{name}</h2><span>{host}</span></div></div>
            <ul>
              <li><Tick />প্লে স্টোর ছাড়াই, এক ট্যাপে খুলবে</li>
              <li><Tick />পূর্ণ পর্দায়, ব্রাউজারের বার ছাড়া</li>
              <li><Tick />প্রায় কোনো জায়গা নেয় না</li>
            </ul>
            {ios && <p className="note">আইফোনে: Safari-র নিচের শেয়ার বোতাম (□↑) চাপুন, তারপর “Add to Home Screen” বা “হোম স্ক্রিনে যোগ করুন”।</p>}
            <button type="button" className="main" onClick={ios ? later : install}>{ios ? 'বুঝেছি' : 'ইনস্টল করুন'}</button>
            <button type="button" className="later" onClick={later}>এখন না</button>
          </div>
        </div>
      )}
    </>
  );
}

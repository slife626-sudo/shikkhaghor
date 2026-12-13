'use client';
import { useState } from 'react';

/**
 * হাজিরার লোকেশন বাছাই: ক্যাম্পাসে দাঁড়িয়ে "আমার এখনকার লোকেশন" (কয়েক সেকেন্ড ধরে সবচেয়ে নির্ভুল মান নেয়),
 * অথবা Google Maps থেকে কপি করা "২৪.৩৬, ৮৮.৫৯" পেস্ট। নিচে ম্যাপে বৃত্তের কেন্দ্র দেখায়।
 */
export function SiteLocationPicker({ lat: lat0, lng: lng0, radius: r0 }: { lat?: number; lng?: number; radius?: number }) {
  const [lat, setLat] = useState(lat0 != null ? String(lat0) : '');
  const [lng, setLng] = useState(lng0 != null ? String(lng0) : '');
  const [radius, setRadius] = useState(String(r0 ?? 100));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  function here() {
    if (!navigator.geolocation) { setMsg('এই ব্রাউজারে লোকেশন নেই'); return; }
    setBusy(true); setMsg('লোকেশন নেওয়া হচ্ছে… (৮ সেকেন্ড, নড়বেন না)');
    let best: GeolocationPosition | null = null;
    const id = navigator.geolocation.watchPosition((p) => {
      if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
      setMsg(`নির্ভুলতা ±${Math.round(best.coords.accuracy)} মিটার…`);
    }, (e) => { setMsg(e.code === 1 ? 'লোকেশনের অনুমতি দিন' : 'লোকেশন পাওয়া যায়নি'); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    setTimeout(() => {
      navigator.geolocation.clearWatch(id); setBusy(false);
      const b = best as GeolocationPosition | null;
      if (!b) return;
      setLat(b.coords.latitude.toFixed(7)); setLng(b.coords.longitude.toFixed(7));
      setMsg(`বসানো হয়েছে — নির্ভুলতা ±${Math.round(b.coords.accuracy)} মিটার${b.coords.accuracy > 50 ? ' (বেশি; খোলা জায়গায় দাঁড়িয়ে আবার চেষ্টা করুন)' : ''}`);
    }, 8000);
  }
  function paste(v: string) {
    const m = /(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(v.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))));
    if (m) { setLat(m[1]); setLng(m[2]); setMsg('পেস্ট থেকে বসানো হয়েছে'); }
  }
  const ok = Number(lat) && Number(lng);
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="row" style={{ alignItems: 'end' }}>
        <button type="button" className="btn p" onClick={here} disabled={busy} style={{ flex: 'none' }}>📍 আমার এখনকার লোকেশন</button>
        <label className="lb" style={{ flex: '1 1 260px' }}>অথবা Google Maps থেকে কপি করে পেস্ট করুন<input placeholder="24.3629285, 88.5968722" onChange={(e: React.ChangeEvent<HTMLInputElement>) => paste(e.target.value)} /></label>
      </div>
      {msg && <p className="sm" style={{ margin: 0 }}>{msg}</p>}
      <div className="fg">
        <label>অক্ষাংশ (Latitude)<input name="lat" value={lat} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLat(e.target.value)} required inputMode="decimal" /></label>
        <label>দ্রাঘিমাংশ (Longitude)<input name="lng" value={lng} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLng(e.target.value)} required inputMode="decimal" /></label>
        <label>সীমা (মিটার)<input name="radius" value={radius} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRadius(e.target.value)} inputMode="numeric" /></label>
      </div>
      <p className="sm mute" style={{ margin: 0 }}>সীমা: এই দূরত্বের ভেতরে থাকলেই হাজিরা নেওয়া যাবে। ক্যাম্পাসের আকার বুঝে ৫০–২০০ মিটার রাখুন; মোবাইলের GPS সাধারণত ১০–৩০ মিটার এদিক-ওদিক করে।</p>
      {ok ? (
        <iframe title="লোকেশন" src={`https://maps.google.com/maps?q=${lat},${lng}&z=17&output=embed`} style={{ width: '100%', height: 240, border: 0, borderRadius: 12 }} loading="lazy" />
      ) : null}
    </div>
  );
}

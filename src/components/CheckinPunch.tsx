'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { distanceM } from '@/lib/staff-att-engine';

type R = { ok: boolean; message: string; dist?: number };

/**
 * চেক-ইন / চেক-আউট বোতাম — মোবাইলের GPS থেকে লোকেশন নিয়ে সার্ভারে পাঠায়।
 * দূরত্ব এখানে শুধু দেখানোর জন্য; আসল যাচাই আর সময় সার্ভারে।
 */
export function CheckinPunch({ slug, canIn, canOut, site, act }: {
  slug: string; canIn: boolean; canOut: boolean;
  site: { name: string; lat: number; lng: number; radius: number } | null;
  act: (slug: string, type: 'in' | 'out', lat: number, lng: number, acc: number) => Promise<R>;
}) {
  const router = useRouter();
  const [clock, setClock] = useState('');
  const [msg, setMsg] = useState<R | null>(null);
  const [where, setWhere] = useState<{ d: number; acc: number } | null>(null);
  const [busy, setBusy] = useState<'' | 'in' | 'out'>('');
  const [, start] = useTransition();
  // চলমান GPS থেকে পাওয়া সর্বশেষ অবস্থান — ১৫ সেকেন্ডের মধ্যের হলে বোতাম চাপলেই সাথে সাথে পাঠানো যায়
  const last = useRef<{ lat: number; lng: number; acc: number; at: number } | null>(null);

  useEffect(() => {
    const t = () => setClock(new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Dhaka' }));
    t();
    const i = setInterval(t, 1000);
    return () => clearInterval(i);
  }, []);

  // পাতা খুললেই আনুমানিক দূরত্ব দেখানো (অনুমতি আগে দেওয়া থাকলে)
  useEffect(() => {
    if (!site || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        last.current = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() };
        setWhere({ d: Math.round(distanceM(p.coords.latitude, p.coords.longitude, site.lat, site.lng)), acc: Math.round(p.coords.accuracy) });
      },
      () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [site]);

  function go(type: 'in' | 'out') {
    if (!navigator.geolocation) { setMsg({ ok: false, message: 'এই ব্রাউজারে লোকেশন সুবিধা নেই — Chrome দিয়ে খুলুন' }); return; }
    setBusy(type); setMsg({ ok: true, message: 'লোকেশন নেওয়া হচ্ছে…' });
    const send = (lat: number, lng: number, acc: number) => start(async () => {
        try {
          const r = await act(slug, type, lat, lng, acc);
          setMsg(r);
          if (r.ok) { if (navigator.vibrate) navigator.vibrate(120); router.refresh(); }
        } catch {
          setMsg({ ok: false, message: 'সংযোগে সমস্যা — ইন্টারনেট দেখে আবার চেষ্টা করুন' });
        } finally { setBusy(''); }
      });
    const l = last.current;
    if (l && Date.now() - l.at < 15000) { send(l.lat, l.lng, l.acc); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => send(p.coords.latitude, p.coords.longitude, p.coords.accuracy),
      (e) => {
        setBusy('');
        setMsg({ ok: false, message: e.code === 1 ? 'লোকেশনের অনুমতি দেওয়া হয়নি — ব্রাউজারের সেটিংসে এই সাইটের Location "Allow" করুন' : 'লোকেশন পাওয়া যায়নি — মোবাইলের Location / GPS চালু করে আবার চেষ্টা করুন' });
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
    );
  }

  const inside = where && site ? where.d <= site.radius : null;
  return (
    <div className="ck-punch">
      <div className="ck-clock" suppressHydrationWarning>{clock || '—'}</div>
      {site ? (
        <div className={`ck-geo ${inside == null ? '' : inside ? 'in' : 'out'}`}>
          <span className="dot" />
          {where ? <>{site.name} থেকে প্রায় <b>{where.d.toLocaleString('bn-BD')} মি</b> {inside ? '— সীমার ভেতরে' : `— ${site.radius.toLocaleString('bn-BD')} মি-এর ভেতরে আসুন`}<small>GPS নির্ভুলতা ±{where.acc.toLocaleString('bn-BD')} মি</small></> : <>লোকেশন খোঁজা হচ্ছে… ({site.name})</>}
        </div>
      ) : <div className="ck-geo out"><span className="dot" />হাজিরার লোকেশন ঠিক করা নেই — অফিসে জানান</div>}
      <div className="ck-btns">
        <button type="button" className="ck-in" disabled={!canIn || !!busy || !site} onClick={() => go('in')}>{busy === 'in' ? 'অপেক্ষা…' : 'চেক-ইন'}<small>আসার সময়</small></button>
        <button type="button" className="ck-out" disabled={!canOut || !!busy || !site} onClick={() => go('out')}>{busy === 'out' ? 'অপেক্ষা…' : 'চেক-আউট'}<small>যাওয়ার সময়</small></button>
      </div>
      {msg && <p className={`ck-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.message}</p>}
    </div>
  );
}

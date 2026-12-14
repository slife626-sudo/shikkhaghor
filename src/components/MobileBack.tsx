'use client';
import { usePathname, useRouter } from 'next/navigation';
import './app-shell.css';

/** মোবাইলে পাতার শিরোনামের বাঁয়ে "ফিরে যান" — আগের পাতা না থাকলে এক ধাপ ওপরের পাতায় */
export function MobileBack() {
  const router = useRouter();
  const path = usePathname() || '/';
  const up = path.replace(/\/[^/]+\/?$/, '') || '/';
  return (
    <button type="button" className="ma-back" aria-label="ফিরে যান"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(up))}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
    </button>
  );
}

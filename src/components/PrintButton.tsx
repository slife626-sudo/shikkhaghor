'use client';
/**
 * প্রিন্ট বোতাম। fileName দিলে প্রিন্টের সময় পাতার শিরোনাম সেটা হয় —
 * "Save as PDF" করলে ফাইলের নামও সেটাই আসে (যেমন ADM-2026-0007-admit-card)।
 */
export function PrintButton({ label = 'প্রিন্ট করুন', fileName, className = 'btn p' }: { label?: string; fileName?: string; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => {
      const old = document.title;
      if (fileName) document.title = fileName;
      window.print();
      if (fileName) setTimeout(() => { document.title = old; }, 1000);
    }}>{label}</button>
  );
}

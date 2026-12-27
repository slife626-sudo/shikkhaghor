import { preload } from 'react-dom';

/** যে ফন্ট পাতার শুরুতেই লাগে, CSS পড়ার আগেই নামানো শুরু হয়। নাম = public/fonts-এর ফাইল (.woff2 ছাড়া) */
export function preloadFonts(...names: string[]) {
  for (const n of names) preload(`/fonts/${n}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
}

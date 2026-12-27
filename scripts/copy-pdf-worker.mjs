// pdf.js-এর worker ফাইলটা public/ ফোল্ডারে কপি করে, যাতে ব্রাউজার /pdf.worker.min.mjs থেকে লোড করতে পারে।
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
try {
  const pkg = require.resolve('pdfjs-dist/package.json');
  const src = join(dirname(pkg), 'legacy', 'build', 'pdf.worker.min.mjs');
  if (!existsSync('public')) mkdirSync('public');
  copyFileSync(src, join('public', 'pdf.worker.min.mjs'));
  console.log('pdf.worker.min.mjs → public/');
} catch (e) {
  console.warn('pdf.js worker copy skipped:', e.message);
}

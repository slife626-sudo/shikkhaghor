// scripts/test-*.ts সব একসাথে চালায়: npm test
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const tsx = createRequire(import.meta.url).resolve('tsx/cli');
const files = readdirSync('scripts').filter((f) => /^test-.*\.ts$/.test(f)).sort();
let failed = 0, next = 0;
async function worker() {
  while (next < files.length) {
    const f = files[next++];
    const [code, out] = await new Promise((res) => {
      let o = '';
      const p = spawn(process.execPath, [tsx, `scripts/${f}`]);
      p.stdout.on('data', (d) => { o += d; });
      p.stderr.on('data', (d) => { o += d; });
      p.on('close', (c) => res([c, o]));
    });
    if (code) failed++;
    console.log(`${code ? '✗' : '✓'} ${f}${code ? '\n' + out : ''}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(failed ? `${failed}টি ব্যর্থ` : `সব ${files.length}টি পাস`);
process.exit(failed ? 1 : 0);

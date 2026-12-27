import assert from 'node:assert/strict';
import { isLocalPath } from '../src/lib/safe-next';

for (const ok of ['/', '/admin', '/portal?c=1&ok=1#fees', '/demo/admin/students?q=%E0%A6%95']) {
  assert.ok(isLocalPath(ok), ok);
  assert.equal(new URL(ok, 'https://site.test').host, 'site.test');
}
for (const bad of ['', 'admin', 'https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', '/a\\b', 'javascript:alert(1)']) {
  assert.ok(!isLocalPath(bad), JSON.stringify(bad));
}
console.log('safe-next ok');

/** রিচ টেক্সট নিরাপত্তার পরীক্ষা — চালান: npx tsx scripts/test-rich-text.ts */
import assert from 'node:assert/strict';
import { richToText, sanitizeRich, textToRich } from '../src/lib/rich-text';

const S = sanitizeRich;
// সাধারণ বিন্যাস থাকে
assert.equal(S('<p>আসসালামু <b>আলাইকুম</b></p>'), '<p>আসসালামু <b>আলাইকুম</b></p>');
assert.equal(S('<div>এক</div><div>দুই</div>'), '<p>এক</p><p>দুই</p>');
assert.equal(S('<strong>x</strong><em>y</em>'), '<b>x</b><i>y</i>');
assert.equal(S('<p style="text-align:center;color:red">x</p>'), '<p style="text-align:center">x</p>');
assert.equal(S('<span style="color: #c00; position:fixed">লাল</span>'), '<span style="color:#c00">লাল</span>');
assert.equal(S('<span style="color:url(javascript:alert(1))">x</span>'), 'x');
assert.equal(S('<ul><li>এক<li>দুই</ul>'), '<ul><li>এক</li><li>দুই</li></ul>');
assert.equal(S('<p><ul><li>ক</li></ul></p>'), '<ul><li>ক</li></ul>');
assert.equal(S('<p style="margin-top:1.4em;margin-bottom:0;line-height:1.75">x</p>'), '<p style="margin-top:1.4em;margin-bottom:0;line-height:1.75">x</p>');
assert.equal(S('<p style="margin-top:900px;line-height:40">x</p>'), '<p>x</p>');
assert.equal(S('<span style="margin-top:1em">x</span>'), 'x');
// আক্রমণ বাদ
assert.equal(S('<script>alert(1)</script><p>ঠিক</p>'), '<p>ঠিক</p>');
assert.equal(S('<img src=x onerror=alert(1)>ছবি'), 'ছবি');
assert.equal(S('<p onclick="alert(1)">x</p>'), '<p>x</p>');
assert.equal(S('<a href="javascript:alert(1)">x</a>'), 'x');
assert.equal(S('<a href="java\nscript:alert(1)">x</a>'), 'x');
assert.equal(S('<a href="https://ex.com">x</a>'), '<a href="https://ex.com" target="_blank" rel="noopener noreferrer nofollow">x</a>');
assert.equal(S('<a href="ex.com/a">x</a>'), '<a href="https://ex.com/a" target="_blank" rel="noopener noreferrer nofollow">x</a>');
assert.equal(S('<iframe src="x"></iframe>ok'), 'ok');
assert.equal(S('<style>p{}</style>ok'), 'ok');
assert.equal(S('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
assert.equal(S('&lt;script&gt;'), '&lt;script&gt;');
assert.equal(S('<p title="x>y" onmouseover=alert(1)>t</p>'), '<p>y&quot; onmouseover=alert(1)&gt;t</p>');
assert.ok(!S('<svg><script>alert(1)</script></svg>x').includes('script'));
// অবন্ধ ট্যাগ বন্ধ হয়
assert.equal(S('<b>মোটা'), '<b>মোটা</b>');
assert.equal(S('</b>x'), 'x');
// দৈর্ঘ্যের সীমা
assert.ok(S('<p>' + 'ক'.repeat(50000) + '</p>', 1000).length < 1200);
// রূপান্তর
assert.equal(richToText('<p>এক</p><ul><li>দুই</li></ul>'), 'এক\n• দুই');
assert.equal(textToRich('এক\nলাইন\n\nদুই'), '<p>এক<br>লাইন</p><p>দুই</p>');
assert.equal(textToRich('<b>'), '<p>&lt;b&gt;</p>');
console.log('সব পরীক্ষা পাস করেছে।');
import { cleanRichInput, editorHtml, isRich, plainOf, toSafeHtml } from '../src/lib/rich-text';
assert.equal(isRich('সাধারণ লেখা'), false);
assert.equal(isRich('<p>রিচ</p>'), true);
assert.equal(isRich('২ < ৩ সত্য'), false);
assert.equal(toSafeHtml('এক\nদুই'), '<p>এক<br>দুই</p>');
assert.equal(toSafeHtml('<p onclick=x>রিচ</p>'), '<p>রিচ</p>');
assert.equal(plainOf('<p>এক</p><p>দুই</p>'), 'এক\nদুই');
assert.equal(plainOf('সাধারণ'), 'সাধারণ');
assert.equal(editorHtml('পুরোনো'), '<p>পুরোনো</p>');
assert.equal(cleanRichInput('<p><br></p>'), '');
assert.equal(cleanRichInput('<p>ক</p>'), '<p>ক</p>');
console.log('রূপান্তরের পরীক্ষাও পাস।');

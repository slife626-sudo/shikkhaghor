/**
 * রিচ টেক্সট (বাণী ইত্যাদি) — অনুমোদিত ট্যাগ/স্টাইল ছাড়া সব বাদ দিয়ে নিরাপদ HTML বানায়।
 * ব্রাউজার (এডিটরে পেস্ট) আর সার্ভার (সেভের আগে) — দুই জায়গায় একই নিয়ম। কোনো প্যাকেজ লাগে না।
 * পরীক্ষা: npx tsx scripts/test-rich-text.ts
 */

/** অনুমোদিত ট্যাগ → এর বদলে যা বসবে (div → p ইত্যাদি) */
const TAGS: Record<string, string> = {
  p: 'p', div: 'p', br: 'br', b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', strike: 's', del: 's',
  h1: 'h3', h2: 'h3', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4', blockquote: 'blockquote',
  ul: 'ul', ol: 'ol', li: 'li', a: 'a', span: 'span', font: 'span', mark: 'mark', sub: 'sub', sup: 'sup', hr: 'hr',
};
const VOID = new Set(['br', 'hr']);
const BLOCK_ALIGN = new Set(['p', 'h3', 'h4', 'blockquote', 'li']);
/** পুরোপুরি (ভেতরের লেখাসহ) বাদ */
const DROP = /<(script|style|iframe|object|embed|noscript|template|svg|math|head|title|textarea|select|button)\b[\s\S]*?<\/\1\s*>/gi;

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
const ALIGN = /^(left|right|center|justify|start|end)$/i;
/** ০ থেকে ৩em (বা ৪৮px) */
const SPACE = /^(0|0?\.\d{1,2}em|[12](\.\d{1,2})?em|3em|[0-9]px|[1-3][0-9]px|4[0-8]px)$/;
/** লাইনের ফাঁক ১ থেকে ৩ */
const LINE = /^([12](\.\d{1,2})?|3)$/;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** HTML entity খুলে আবার নিরাপদে বাঁধা — দ্বিগুণ escape হয় না */
function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return "'"; if (k === 'nbsp') return ' ';
    const n = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  });
}

function attrs(raw: string) {
  const out: Record<string, string> = {};
  const re = /([a-z][a-z0-9-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

function safeHref(h: string) {
  const v = h.trim().replace(/[\u0000-\u001f\s]+/g, '');
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^(\/|#)/.test(v) && !v.startsWith('//')) return v;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(v)) return 'https://' + v; // "example.com" লিখলে
  return '';
}

function style(tag: string, a: Record<string, string>) {
  const keep: string[] = [];
  const decl = (a.style ?? '').split(';').map((d) => d.split(':')).filter((x) => x.length >= 2);
  for (const [k0, ...rest] of decl) {
    const k = k0.trim().toLowerCase(), v = rest.join(':').trim();
    if (k === 'text-align' && BLOCK_ALIGN.has(tag) && ALIGN.test(v)) keep.push(`text-align:${v.toLowerCase()}`);
    // অনুচ্ছেদের আগে/পরে ফাঁক ও লাইনের ফাঁক — সীমার মধ্যে
    if ((k === 'margin-top' || k === 'margin-bottom') && BLOCK_ALIGN.has(tag) && SPACE.test(v)) keep.push(`${k}:${v}`);
    if (k === 'line-height' && BLOCK_ALIGN.has(tag) && LINE.test(v)) keep.push(`line-height:${v}`);
    if ((k === 'color' || k === 'background-color') && (tag === 'span' || tag === 'mark') && COLOR.test(v)) keep.push(`${k}:${v}`);
    if (k === 'font-weight' && tag === 'span' && /^(bold|[6-9]00)$/.test(v)) keep.push('font-weight:700');
    if (k === 'font-style' && tag === 'span' && v === 'italic') keep.push('font-style:italic');
    if (k === 'text-decoration' && tag === 'span' && /underline/.test(v)) keep.push('text-decoration:underline');
  }
  // পুরোনো <font color> / align="center"
  if (tag === 'span' && a.color && COLOR.test(a.color)) keep.push(`color:${a.color}`);
  if (BLOCK_ALIGN.has(tag) && a.align && ALIGN.test(a.align)) keep.push(`text-align:${a.align.toLowerCase()}`);
  return keep.length ? ` style="${esc(keep.join(';'))}"` : '';
}

/** যেকোনো HTML → অনুমোদিত অংশটুকু। maxLen ছাড়ালে বাদ পড়া অংশ কেটে যায় (ট্যাগ ঠিকমতো বন্ধ থাকে)। */
export function sanitizeRich(input: string, maxLen = 20000): string {
  const src = String(input ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(DROP, '');
  const out: string[] = [];
  const stack: string[] = [];
  let len = 0;
  const re = /<\/?([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)|(<)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) && len < maxLen) {
    if (m[3] !== undefined || m[4] !== undefined) {
      const t = esc(decode(m[3] ?? '<').slice(0, Math.max(0, maxLen - len)));
      out.push(t); len += t.length; continue;
    }
    const closing = m[0][1] === '/';
    const tag = TAGS[m[1].toLowerCase()];
    if (!tag) continue; // অচেনা ট্যাগ বাদ, ভেতরের লেখা থাকে
    if (closing) {
      const i = stack.lastIndexOf(tag);
      if (i === -1) continue;
      while (stack.length > i) out.push(`</${stack.pop()}>`);
      continue;
    }
    const a = attrs(m[2]);
    if (VOID.has(tag)) {
      if (tag === 'hr' && ['p', 'h3', 'h4'].includes(stack[stack.length - 1])) out.push(`</${stack.pop()}>`);
      out.push(`<${tag}>`); continue;
    }
    let extra = style(tag, a);
    if (tag === 'a') {
      const href = safeHref(a.href ?? '');
      if (!href) continue;
      extra = ` href="${esc(href)}"` + (/^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer nofollow"' : '');
    }
    if ((tag === 'span') && !extra) continue; // স্টাইলহীন span অপ্রয়োজনীয়
    // ব্লকের ভেতরে ব্লক (p-এর ভেতর p) — আগেরটা বন্ধ করে নতুন শুরু
    if (['p', 'h3', 'h4', 'ul', 'ol', 'blockquote'].includes(tag) && stack.length && ['p', 'h3', 'h4'].includes(stack[stack.length - 1])) out.push(`</${stack.pop()}>`);
    if (tag === 'li' && stack[stack.length - 1] === 'li') out.push(`</${stack.pop()}>`);
    out.push(`<${tag}${extra}>`);
    stack.push(tag);
  }
  while (stack.length) out.push(`</${stack.pop()}>`);
  return out.join('')
    .replace(/<(p|h3|h4|blockquote|li|b|i|u|s|span|mark|a)(\s[^>]*)?>(\s|&nbsp;| |<br>)*<\/\1>/g, (x, t) => (t === 'p' ? '' : x)) // খালি অনুচ্ছেদ
    .trim();
}

/** রিচ টেক্সট → সাধারণ লেখা (সারাংশ, পুরোনো জায়গা ও খোঁজার জন্য) */
export function richToText(html: string) {
  return decode(String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h3|h4|blockquote|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ''))
    .replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** পুরোনো সাধারণ লেখা → অনুচ্ছেদে ভাগ করা HTML (এডিটরে প্রথমবার খোলার সময়) */
export function textToRich(text: string) {
  return String(text ?? '').split(/\n{2,}|\r\n\r\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\r?\n/g, '<br>')}</p>`).join('');
}

/** লেখাটা রিচ টেক্সট (HTML) কি না — পুরোনো সাধারণ লেখা আর নতুন রিচ লেখা দুটোই একই ঘরে থাকতে পারে */
export const isRich = (v?: string | null) => !!v && /^\s*<(p|h3|h4|ul|ol|blockquote|b|i|u|s|span|a|br|div|hr|mark)[\s>/]/i.test(v);
/** দেখানোর জন্য নিরাপদ HTML — রিচ হলে যাচাই করে, সাধারণ লেখা হলে অনুচ্ছেদে ভাগ করে */
export const toSafeHtml = (v?: string | null) => (isRich(v) ? sanitizeRich(v!) : textToRich(v ?? ''));
/** সারাংশ / খোঁজা / SMS-এর জন্য সাধারণ লেখা */
export const plainOf = (v?: string | null) => (isRich(v) ? richToText(v!) : (v ?? ''));
/** এডিটরে খোলার জন্য — সাধারণ লেখা হলে অনুচ্ছেদে রূপান্তর */
export const editorHtml = (v?: string | null) => (isRich(v) ? v! : textToRich(v ?? ''));
/** সেভের আগে: যাচাই করা HTML; কোনো লেখা না থাকলে ফাঁকা */
export const cleanRichInput = (v: unknown, max = 20000) => {
  const h = sanitizeRich(String(v ?? ''), max);
  return richToText(h) ? h : '';
};

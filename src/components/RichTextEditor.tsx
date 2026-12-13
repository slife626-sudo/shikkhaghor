'use client';
import { useEffect, useRef, useState } from 'react';
import { richToText, sanitizeRich } from '@/lib/rich-text';
import './rich-text.css';

const COLORS = ['#14201b', '#0f6b4f', '#1240e0', '#b3261e', '#b45309', '#7c3aed', '#64748b'];
const MARKS = ['#fff3b0', '#d9f2e3', '#dbe6ff', '#fde2e1'];

type Cmd = { cmd: string; arg?: string; label: string; title: string; key?: string };
const GROUPS: Cmd[][] = [
  [{ cmd: 'undo', label: '↶', title: 'আগের অবস্থা (Ctrl+Z)' }, { cmd: 'redo', label: '↷', title: 'আবার (Ctrl+Y)' }],
  [
    { cmd: 'bold', label: 'B', title: 'মোটা (Ctrl+B)', key: 'b' }, { cmd: 'italic', label: 'I', title: 'বাঁকা (Ctrl+I)', key: 'i' },
    { cmd: 'underline', label: 'U', title: 'নিচে দাগ (Ctrl+U)', key: 'u' }, { cmd: 'strikeThrough', label: 'S', title: 'কাটা দাগ', key: 's' },
  ],
  [
    { cmd: 'formatBlock', arg: 'p', label: '¶', title: 'সাধারণ অনুচ্ছেদ' }, { cmd: 'formatBlock', arg: 'h3', label: 'H', title: 'শিরোনাম' },
    { cmd: 'formatBlock', arg: 'h4', label: 'h', title: 'উপশিরোনাম' }, { cmd: 'formatBlock', arg: 'blockquote', label: '❝', title: 'উদ্ধৃতি (বড় করে দেখাবে)' },
  ],
  [{ cmd: 'insertUnorderedList', label: '•', title: 'বুলেট তালিকা', key: 'ul' }, { cmd: 'insertOrderedList', label: '১.', title: 'নম্বর তালিকা', key: 'ol' }],
  [
    { cmd: 'justifyLeft', label: '⯇', title: 'বাঁয়ে', key: 'al' }, { cmd: 'justifyCenter', label: '≡', title: 'মাঝে', key: 'ac' },
    { cmd: 'justifyRight', label: '⯈', title: 'ডানে', key: 'ar' }, { cmd: 'justifyFull', label: '☰', title: 'দুই পাশে সমান', key: 'aj' },
  ],
];

/**
 * সহজ রিচ টেক্সট এডিটর — মোটা, বাঁকা, শিরোনাম, উদ্ধৃতি, তালিকা, সারিবদ্ধ, রং, হাইলাইট, লিংক।
 * ফলাফল নিরাপদ HTML হিসেবে লুকানো ঘরে (name) যায়; সার্ভারেও আবার যাচাই হয়।
 */
export function RichTextEditor({ name, initial, placeholder, maxLength = 20000, minHeight = 220 }: {
  name: string; initial: string; placeholder?: string; maxLength?: number; minHeight?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState(() => sanitizeRich(initial, maxLength));
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [panel, setPanel] = useState<'' | 'color' | 'mark' | 'link'>('');
  const [link, setLink] = useState('');
  const saved = useRef<Range | null>(null);

  useEffect(() => {
    if (box.current) box.current.innerHTML = html;
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* পুরোনো ব্রাউজার */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sync = () => {
    const el = box.current;
    if (!el) return;
    setHtml(sanitizeRich(el.innerHTML, maxLength));
    const q = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
    setActive({ b: q('bold'), i: q('italic'), u: q('underline'), s: q('strikeThrough'), ul: q('insertUnorderedList'), ol: q('insertOrderedList'),
      al: q('justifyLeft'), ac: q('justifyCenter'), ar: q('justifyRight'), aj: q('justifyFull') });
  };
  const keepSel = () => {
    const s = window.getSelection();
    if (s && s.rangeCount && box.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange();
  };
  const restoreSel = () => {
    const s = window.getSelection();
    // নির্বাচন এখনো এডিটরের ভেতরে থাকলে সেটাই; বাইরে চলে গেলে (রঙের ঘর, লিংকের ঘর) আগেরটা ফেরানো
    if (s && s.rangeCount && box.current?.contains(s.anchorNode)) return;
    box.current?.focus();
    if (saved.current && s) { s.removeAllRanges(); s.addRange(saved.current); }
  };
  const run = (cmd: string, arg?: string) => {
    restoreSel();
    try { document.execCommand('styleWithCSS', false, cmd === 'foreColor' || cmd === 'hiliteColor' ? 'true' : 'false'); } catch { /* */ }
    document.execCommand(cmd, false, arg);
    sync(); keepSel();
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    // অন্য জায়গা (Word, ওয়েবসাইট) থেকে আনা বাড়তি স্টাইল বাদ দিয়ে বসানো
    e.preventDefault();
    const h = e.clipboardData.getData('text/html');
    const t = e.clipboardData.getData('text/plain');
    const clean = h ? sanitizeRich(h, maxLength).replace(/ style="[^"]*"/g, '') : t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\r?\n/g, '<br>');
    document.execCommand('insertHTML', false, clean);
    sync();
  };

  const text = richToText(html);
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;

  return (
    <div className="rte">
      <input type="hidden" name={name} value={html} />
      <div className="rte-bar" role="toolbar" aria-label="লেখার বিন্যাস" onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
        {GROUPS.map((g, i) => (
          <span key={i} className="rte-g">
            {g.map((c) => (
              <button key={c.title} type="button" title={c.title} aria-label={c.title} aria-pressed={c.key ? !!active[c.key] : undefined}
                className={`${c.key && active[c.key] ? 'on' : ''} ${c.cmd === 'bold' ? 'b' : c.cmd === 'italic' ? 'i' : c.cmd === 'underline' ? 'u' : c.cmd === 'strikeThrough' ? 's' : ''}`}
                onClick={() => run(c.cmd, c.arg)}>{c.label}</button>
            ))}
          </span>
        ))}
        <span className="rte-g">
          <button type="button" title="লেখার রং" aria-label="লেখার রং" onClick={() => { keepSel(); setPanel(panel === 'color' ? '' : 'color'); }}><span className="rte-a">A</span></button>
          <button type="button" title="হাইলাইট" aria-label="হাইলাইট" onClick={() => { keepSel(); setPanel(panel === 'mark' ? '' : 'mark'); }}><span className="rte-hl">ab</span></button>
          <button type="button" title="লিংক" aria-label="লিংক" onClick={() => { keepSel(); setPanel(panel === 'link' ? '' : 'link'); }}>🔗</button>
          <button type="button" title="বিন্যাস মুছুন" aria-label="বিন্যাস মুছুন" onClick={() => { run('removeFormat'); run('unlink'); }}>⌫</button>
        </span>
        {panel === 'color' && (
          <div className="rte-pop">{COLORS.map((c) => <button key={c} type="button" className="sw" style={{ background: c }} aria-label={`রং ${c}`} onClick={() => { run('foreColor', c); setPanel(''); }} />)}</div>
        )}
        {panel === 'mark' && (
          <div className="rte-pop">
            {MARKS.map((c) => <button key={c} type="button" className="sw" style={{ background: c }} aria-label={`হাইলাইট ${c}`} onClick={() => { run('hiliteColor', c); setPanel(''); }} />)}
            <button type="button" className="sw none" aria-label="হাইলাইট মুছুন" onClick={() => { run('hiliteColor', 'transparent'); setPanel(''); }}>✕</button>
          </div>
        )}
        {panel === 'link' && (
          <div className="rte-pop link">
            <input value={link} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLink(e.target.value)} placeholder="https://…" aria-label="লিংকের ঠিকানা"
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); if (link.trim()) run('createLink', link.trim()); setPanel(''); setLink(''); } }} />
            <button type="button" className="btn s p" onClick={() => { if (link.trim()) run('createLink', link.trim()); setPanel(''); setLink(''); }}>বসান</button>
          </div>
        )}
      </div>
      <div
        ref={box}
        className="rte-area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder ?? 'লেখা'}
        data-ph={placeholder ?? ''}
        data-empty={!text ? 'y' : undefined}
        style={{ minHeight }}
        onInput={sync}
        onKeyUp={() => { sync(); keepSel(); }}
        onMouseUp={() => { sync(); keepSel(); }}
        onBlur={keepSel}
        onPaste={onPaste}
      />
      <div className="rte-foot">
        <span>লেখা নির্বাচন করে ওপরের বোতাম চাপুন · ❝ দিলে উদ্ধৃতি হিসেবে বড় করে দেখাবে</span>
        <span>{words.toLocaleString('bn-BD')} শব্দ</span>
      </div>
    </div>
  );
}

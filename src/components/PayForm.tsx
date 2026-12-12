'use client';
import { useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { taka } from '@/lib/format';

const METHODS = ['ক্যাশ', 'বিকাশ', 'নগদ', 'রকেট', 'ব্যাংক'];

function Submit() {
  const { pending } = useFormStatus();
  return <button className="btn p" disabled={pending}>{pending ? 'সেভ হচ্ছে…' : 'আদায় করুন ও রসিদ দিন'}</button>;
}

/** ফি আদায়ের ফর্ম — ইনভয়েস বাছাই করলে মোট টাকা নিজে থেকে বসে */
export function PayForm({ action, studentId, invoices }: {
  action: (fd: FormData) => Promise<void>;
  studentId: string;
  invoices: { id: string; label: string; due: number }[];
}) {
  const [picked, setPicked] = useState(() => new Set(invoices.map((i) => i.id)));
  const total = useMemo(() => invoices.filter((i) => picked.has(i.id)).reduce((a, i) => a + i.due, 0), [picked, invoices]);
  const [amount, setAmount] = useState<number | ''>(total);
  const [method, setMethod] = useState(METHODS[0]);

  function toggle(id: string) {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id); else n.add(id);
    setPicked(n);
    setAmount(invoices.filter((i) => n.has(i.id)).reduce((a, i) => a + i.due, 0));
  }

  return (
    <form action={action}>
      <input type="hidden" name="studentId" value={studentId} />
      <div className="list">
        {invoices.map((i) => (
          <div key={i.id}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input type="checkbox" name="inv" value={i.id} checked={picked.has(i.id)} onChange={() => toggle(i.id)} style={{ width: 22, minHeight: 22 }} />
              {i.label}
            </label>
            <b>{taka(i.due)}</b>
          </div>
        ))}
      </div>
      <p>নির্বাচিত মোট: <b>{taka(total)}</b></p>
      <div className="fg">
        <label>আদায়ের পরিমাণ<input name="amount" type="number" min={1} max={total} required value={amount} onChange={(e) => setAmount(e.target.value === '' ? '' : +e.target.value)} /></label>
        <label>মাধ্যম<select name="method" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
        {method !== 'ক্যাশ' && <label>TrxID / রেফারেন্স<input name="trxId" /></label>}
        <label>নোট<input name="note" placeholder="ঐচ্ছিক" /></label>
      </div>
      <div className="actions"><Submit /></div>
    </form>
  );
}

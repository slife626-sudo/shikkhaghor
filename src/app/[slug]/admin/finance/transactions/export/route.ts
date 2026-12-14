import { csvCell } from '@/lib/admission';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { memberOrNull } from '@/lib/tenant';
import { allTransactions } from '@/lib/transactions';
import { parseFilter, TX_CSV_HEAD, txCsvRow } from '@/lib/transactions-engine';

/** সব লেনদেন CSV — পাতার একই ছাঁকনি (?from=&to=&k=&m=&q=) */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await memberOrNull(slug, ['admin', 'accountant']);
  if (!ctx) return new Response('অনুমতি নেই', { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = parseFilter(sp, todayBD());
  const rows = await allTransactions(ctx.inst.id, f, `${instBase(slug)}/admin`);
  const out = [TX_CSV_HEAD, ...rows.map(txCsvRow)];
  return new Response('﻿' + out.map((r) => r.map(csvCell).join(',')).join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="transactions-${f.from}-to-${f.to}.csv"`, 'cache-control': 'private, no-store' },
  });
}

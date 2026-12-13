import { csvCell } from '@/lib/admission';
import { monthRegister } from '@/lib/staff-att-month';
import { DAY_LABEL } from '@/lib/staff-att-engine';
import { memberOrNull } from '@/lib/tenant';

/** মাসের হাজিরা CSV — ?m=YYYY-MM, ?t=detail হলে প্রতিদিনের সারি */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await memberOrNull(slug, ['admin']);
  if (!ctx) return new Response('অনুমতি নেই', { status: 403 });
  const u = new URL(req.url).searchParams;
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(u.get('m') ?? '') ? u.get('m')! : new Date().toISOString().slice(0, 7);
  const { rows } = await monthRegister(ctx.inst, ym);
  const h = (m: number) => (m / 60).toFixed(2);
  let out: unknown[][];
  if (u.get('t') === 'detail') {
    out = [['কোড', 'নাম', 'পদবি', 'তারিখ', 'অবস্থা', 'চেক-ইন', 'চেক-আউট', 'দেরি (মিনিট)', 'আগে যাওয়া (মিনিট)', 'কাজ (ঘণ্টা)', 'নোট']];
    for (const r of rows) for (const d of r.days) if (d.code !== '-') {
      out.push([r.m.code, r.m.name, r.m.designation, d.d, DAY_LABEL[d.code], d.inTime, d.outTime, d.lateMin || '', d.earlyMin || '', d.workMin ? h(d.workMin) : '', [d.note, d.manual ? 'সংশোধিত' : '', d.missingOut ? 'OUT দেননি' : ''].filter(Boolean).join('; ')]);
    }
  } else {
    out = [['কোড', 'নাম', 'পদবি', 'কর্মদিবস', 'উপস্থিত', 'দেরিতে', 'অনুপস্থিত', 'ছুটি', 'বিনা বেতনে ছুটি', 'ছুটির দিন', 'সাপ্তাহিক ছুটি', 'মোট দেরি (মিনিট)', 'আগে যাওয়া (মিনিট)', 'কাজ (ঘণ্টা)', 'ওভারটাইম (ঘণ্টা)', 'OUT দেননি']];
    for (const { m, sum } of rows) out.push([m.code, m.name, m.designation, sum.workDays, sum.present, sum.late, sum.absent, sum.leave, sum.unpaidLeave, sum.holiday, sum.weekly, sum.lateMin, sum.earlyMin, h(sum.workMin), h(sum.overMin), sum.missingOut]);
  }
  return new Response('﻿' + out.map((r) => r.map(csvCell).join(',')).join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="staff-attendance-${ym}${u.get('t') === 'detail' ? '-daily' : ''}.csv"`, 'cache-control': 'private, no-store' },
  });
}

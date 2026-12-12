import { and, eq, gte } from 'drizzle-orm';
import { db } from '@/db';
import { attendance } from '@/db/schema';
import { bn, bnDate, todayBD } from '@/lib/format';

const WEEK = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

/** একজন শিক্ষার্থীর গত ৫ সপ্তাহের রঙিন হাজিরা — অ্যাডমিন প্রোফাইল আর অভিভাবক পোর্টালে */
export async function AttendanceCalendar({ studentId }: { studentId: string }) {
  const today = todayBD();
  const from = new Date(Date.parse(today) - 34 * 86400000).toISOString().slice(0, 10);
  const att = await db.select({ date: attendance.date, status: attendance.status }).from(attendance)
    .where(and(eq(attendance.studentId, studentId), gte(attendance.date, from)));
  const map = new Map(att.map((a) => [a.date, a.status]));
  const start = new Date(Date.parse(from));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const days: string[] = [];
  for (let d = new Date(start); d.toISOString().slice(0, 10) <= today; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const present = att.filter((a) => a.status !== 'A').length;
  const pct = att.length ? Math.round((present * 100) / att.length) : null;

  return (
    <div>
      <p style={{ marginTop: 0 }}>
        {pct == null ? <span className="mute">গত ৫ সপ্তাহে এখনো হাজিরা নেওয়া হয়নি।</span>
          : <>উপস্থিতি <b className={pct < 75 ? 'bad' : 'ok'}>{bn(pct)}%</b> · অনুপস্থিত <b>{bn(att.length - present)}</b> দিন · দেরিতে {bn(att.filter((a) => a.status === 'L').length)} দিন</>}
      </p>
      <div className="cal" style={{ maxWidth: 520 }}>
        {WEEK.map((w) => <b key={w} className="sm mute">{w}</b>)}
        {days.map((d) => <span key={d} className={map.get(d) ?? (d < from ? 'x' : '')} title={bnDate(d)}>{bn(+d.slice(8))}</span>)}
      </div>
      <p className="sm mute">সবুজ উপস্থিত, লাল অনুপস্থিত, কমলা দেরিতে, ধূসর হাজিরা নেওয়া হয়নি।</p>
    </div>
  );
}

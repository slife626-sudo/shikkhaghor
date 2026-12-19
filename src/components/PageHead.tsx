import { bnDate, todayBD } from '@/lib/format';
import { HelpButton } from './HelpButton';
import { MobileBack } from './MobileBack';

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="top">
      {/* "ফিরে যান" বোতাম শুধু মোবাইলের অ্যাপ-চেহারায় দেখায় (app-shell.css); "?" শুধু অ্যাডমিন প্যানেলে, যে পাতার সাহায্য লেখা আছে */}
      <div><MobileBack /><div><h1>{title}</h1><small>{sub ?? bnDate(todayBD())}</small></div><HelpButton /></div>
      {children && <div className="row" style={{ flex: 'none' }}>{children}</div>}
    </header>
  );
}

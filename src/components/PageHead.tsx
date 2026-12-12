import { bnDate, todayBD } from '@/lib/format';

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="top">
      <div><h1>{title}</h1><small>{sub ?? bnDate(todayBD())}</small></div>
      {children && <div className="row" style={{ flex: 'none' }}>{children}</div>}
    </header>
  );
}

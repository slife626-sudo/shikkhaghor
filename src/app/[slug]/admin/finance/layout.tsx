import { SetupNeeded } from '@/components/SetupNeeded';
import { FINANCE_TABLES, missingTables } from '@/lib/db-ready';

/** হিসাব কেন্দ্রের সব পাতার আগে: টেবিল না থাকলে নির্দেশনা দেখায় */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const missing = await missingTables(FINANCE_TABLES);
  if (missing.length) return <SetupNeeded title="হিসাব কেন্দ্র" file="neon-update-5.sql" missing={missing} />;
  return <>{children}</>;
}

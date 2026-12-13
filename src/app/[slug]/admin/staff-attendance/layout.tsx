import { SetupNeeded } from '@/components/SetupNeeded';
import { missingTables, STAFF_ATT_TABLES } from '@/lib/db-ready';

/** কর্মচারী হাজিরার সব পাতার আগে: টেবিল না থাকলে নির্দেশনা দেখায় */
export default async function StaffAttLayout({ children }: { children: React.ReactNode }) {
  const missing = await missingTables(STAFF_ATT_TABLES);
  if (missing.length) return <SetupNeeded title="কর্মচারী হাজিরা" file="neon-update-6.sql" missing={missing} />;
  return <>{children}</>;
}

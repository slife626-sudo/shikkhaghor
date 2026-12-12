import { SetupNeeded } from '@/components/SetupNeeded';
import { missingTables, RESULT_TABLES } from '@/lib/db-ready';

/** ফলাফল কেন্দ্রের সব পাতার আগে: টেবিল না থাকলে নির্দেশনা দেখায় */
export default async function ResultCenterLayout({ children }: { children: React.ReactNode }) {
  const missing = await missingTables(RESULT_TABLES);
  if (missing.length) return <SetupNeeded title="ফলাফল কেন্দ্র" file="neon-update-4.sql" missing={missing} />;
  return <>{children}</>;
}

import { neon, Pool } from '@neondatabase/serverless';
import { drizzle as drizzleHttp, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import { drizzle as drizzleWs, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

type Schema = typeof schema;
let _db: NeonHttpDatabase<Schema> | undefined;

function url() {
  const u = process.env.DATABASE_URL;
  if (!u) throw new Error('DATABASE_URL সেট করা নেই (.env.local বা Vercel Environment Variables দেখুন)');
  return u;
}

/**
 * সাধারণ কোয়েরির জন্য HTTP ড্রাইভার — প্রতিটি কোয়েরি একটা দ্রুত HTTP রিকোয়েস্ট, সার্ভারলেসে সবচেয়ে ভালো।
 * প্রথমবার ব্যবহারের সময় তৈরি হয়, যাতে build-এর সময় DATABASE_URL না থাকলেও সমস্যা না হয়।
 */
export const db = new Proxy({} as NeonHttpDatabase<Schema>, {
  get(_t, prop) {
    _db ??= drizzleHttp(neon(url()), { schema });
    const v = Reflect.get(_db, prop, _db);
    return typeof v === 'function' ? v.bind(_db) : v;
  },
});

export type TxDb = Parameters<Parameters<NeonDatabase<Schema>['transaction']>[0]>[0];

/**
 * টাকা আদায়ের মতো কাজে, যেখানে কয়েকটা লেখা একসাথে সফল বা একসাথে বাতিল হতে হবে,
 * WebSocket কানেকশনে আসল ট্রানজ্যাকশন। (Node 22-এ WebSocket বিল্ট-ইন আছে।)
 */
export async function withTx<T>(fn: (tx: TxDb) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url() });
  try {
    const d = drizzleWs(pool, { schema });
    return await d.transaction(fn);
  } finally {
    await pool.end();
  }
}

export { schema };

'use server';

import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/** গেটওয়ের সেটিং — পাসওয়ার্ড খালি রাখলে আগেরটাই থাকে; পাসওয়ার্ড site.gatewaySecret-এ (config-এ নয়) */
export async function saveGateway(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const back = `${instBase(slug)}/admin/online-pay`;
  let url = back;
  try {
    const storeId = String(fd.get('storeId') ?? '').trim().slice(0, 80);
    const secret = String(fd.get('secret') ?? '').trim().slice(0, 200);
    const enabled = fd.get('enabled') === 'on', sandbox = fd.get('sandbox') === 'on';
    if (enabled && !storeId) throw new UserError('Store ID দিন');
    if (enabled && !secret && !inst.site?.gatewaySecret) throw new UserError('Store Password দিন');
    const cfg = JSON.stringify({ gateway: { enabled, sandbox, storeId } });
    const site = secret
      ? sql`jsonb_set(jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${cfg}::jsonb), '{gatewaySecret}', to_jsonb(${secret}::text))`
      : sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${cfg}::jsonb)`;
    await db.update(institutions).set({ site }).where(eq(institutions.id, inst.id));
    url = `${back}?ok=1`;
  } catch (e) {
    url = `${back}?e=${encodeURIComponent(errorText(e))}`;
  }
  revalidatePath(back);
  redirect(url);
}

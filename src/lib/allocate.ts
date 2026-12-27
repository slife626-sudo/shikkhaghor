/**
 * জমার টাকা কোন ইনভয়েসে কত বসবে — ডেটাবেস ছাড়া অংশ, যাতে পরীক্ষা করা যায়।
 * scripts/test-allocate.ts
 */
export type DueInvoice = { id: string; amount: number; paid: number };

/** ক্রম অনুযায়ী আগেরটা আগে ভরে। left > 0 মানে জমা টাকা সব বকেয়ার চেয়ে বেশি। */
export function allocate(invs: DueInvoice[], amount: number) {
  let left = Math.round(amount);
  const lines: { invoiceId: string; amount: number }[] = [];
  for (const i of invs) {
    const due = i.amount - i.paid;
    if (due <= 0 || left <= 0) continue;
    const x = Math.min(due, left);
    lines.push({ invoiceId: i.id, amount: x });
    left -= x;
  }
  return { lines, left };
}

/** বাছাই করা ইনভয়েস আগে, তারপর বাকিগুলো — প্রতিটি ভাগে আগের ক্রম (পুরোনো আগে) ঠিক থাকে */
export function pickedFirst<T extends { id: string }>(invs: T[], picked: string[]) {
  const p = new Set(picked);
  return [...invs.filter((i) => p.has(i.id)), ...invs.filter((i) => !p.has(i.id))];
}

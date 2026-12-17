import { formatPackSize } from './productPacks.mjs';

// Pack details of one-time orders, keyed by order ID. Older orders have none.
export async function fetchOrderPacks(supabase, orderIds) {
  const byOrder = {};
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data, error } = await supabase.rpc('smf_order_packs', {
      p_order_ids: orderIds.slice(i, i + 200)
    });
    if (error) {
      console.warn('Pack details unavailable', error.code);
      return byOrder;
    }
    for (const row of data || []) byOrder[row.order_id] = row.packs;
  }
  return byOrder;
}

// "500ML × 3, 1L × 1" for one product of an order, or '' when unknown.
export function packsText(packs, productId) {
  return (Array.isArray(packs) ? packs : [])
    .filter(pack => String(pack.product_id) === String(productId))
    .map(pack => `${formatPackSize(Number(pack.pack_size), pack.base_unit)} × ${pack.pack_count}`)
    .join(', ');
}

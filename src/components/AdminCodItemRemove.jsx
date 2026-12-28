import { useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';

const validQuantity = value =>
  /^\d+(\.\d{1,3})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 1000000;

// Removes one item (or part of one) from a cash on delivery order. No money moves: the amount to
// collect on delivery goes down by the item's price.
export default function AdminCodItemRemove({ orderId, orderNumber, productId, productName, remaining, unitPrice, onDone, showToast }) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(remaining));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amount = validQuantity(qty) ? Math.round(Number(qty) * Number(unitPrice) * 100) / 100 : null;
  const valid = validQuantity(qty) && Number(qty) <= remaining && reason.trim() && reason.trim().length <= 400;

  async function save() {
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('smf_admin_remove_cod_item', {
        p_order_id: String(orderId), p_product_id: String(productId),
        p_quantity: Number(qty), p_reason: reason.trim()
      });
      if (rpcError) throw rpcError;
      showToast?.(data?.order_cancelled
        ? 'Last item removed. The order is now cancelled.'
        : `Item removed. Collect ₹${amount ?? ''} less on delivery.`, 'success');
      setOpen(false);
      setReason('');
      await onDone?.();
    } catch (err) {
      setError(err?.message || 'Item was not removed. Refresh the orders list.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return (
    <div className="mt-1 text-xs">
      <button type="button" onClick={() => { setQty(String(remaining)); setError(''); setOpen(true); }}
        className="font-semibold text-blue-700 hover:underline">
        Remove item (cash on delivery)
      </button>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true"
      onClick={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 text-sm shadow-2xl space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#042B1B]">Remove item from cash on delivery order</h3>
            <p className="text-xs text-stone-500">{[orderNumber, productName].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Close"
            className="text-xl leading-none text-stone-500 hover:text-stone-800 disabled:opacity-50">×</button>
        </div>
        <label className="block">Quantity to remove (litres or kg, not packs). Left on the order: {remaining}
          <input type="number" min="0.001" step="0.001" value={qty} disabled={busy}
            onChange={e => setQty(e.target.value)} className="block w-32 rounded border p-2" />
        </label>
        {amount != null && Number(qty) <= remaining && (
          <p>Amount to collect goes down by <strong>₹{amount}</strong>.</p>
        )}
        {validQuantity(qty) && Number(qty) > remaining && (
          <p role="alert" className="text-red-700">Only {remaining} is left on this order.</p>
        )}
        <label className="block">Reason
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={400} disabled={busy}
            className="block w-full rounded border p-2" />
        </label>
        <p className="text-xs text-stone-600">Removing every item cancels the order. No money moves; the customer pays less on delivery.</p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button type="button" onClick={save} disabled={busy || !valid}
          className="w-full rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
          {busy ? 'Removing…' : 'Remove item'}
        </button>
      </div>
    </div>,
    document.body
  );
}

// A customer's request to cancel an item, shown on the admin order row.
export function CancelRequestNote({ request, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  async function resolve(status) {
    if (busy) return;
    if (!window.confirm(status === 'done'
      ? 'Mark this request as done? Do this after you have removed or refunded the item.'
      : 'Decline this request? The item stays on the order.')) return;
    setBusy(true);
    const { error } = await supabase.rpc('smf_admin_resolve_cancel_request', { p_id: request.id, p_status: status, p_note: null });
    setBusy(false);
    if (error) { showToast?.(error.message || 'Unable to update the request', 'error'); return; }
    showToast?.(status === 'done' ? 'Request marked as done.' : 'Request declined.', 'success');
    onDone?.();
  }
  return (
    <div className="mt-1 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
      <p className="font-bold">Customer asked to cancel this item</p>
      <p>{request.reason}</p>
      <div className="mt-1 flex gap-3">
        <button type="button" disabled={busy} onClick={() => resolve('done')} className="font-bold text-emerald-800 underline disabled:opacity-50">Mark done</button>
        <button type="button" disabled={busy} onClick={() => resolve('declined')} className="font-bold text-red-700 underline disabled:opacity-50">Decline</button>
      </div>
    </div>
  );
}

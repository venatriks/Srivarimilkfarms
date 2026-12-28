import { useState } from 'react';
import { API_BASE_URL } from '../lib/apiConfig';
import { supabase } from '../lib/supabase';

// Records a refund the admin already made in the Razorpay dashboard. The server checks the refund
// with Razorpay before it marks the order refunded. No money moves from here.
export default function RecordRazorpayRefund({ orderId, orderNumber, amount, onDone, showToast }) {
  const [open, setOpen] = useState(false);
  const [refundId, setRefundId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validId = /^rfnd_[A-Za-z0-9]+$/.test(refundId.trim());

  async function save() {
    if (busy || !validId || !reason.trim()) return;
    if (!window.confirm(
      `Mark ${orderNumber || 'this order'} as fully refunded (Rs ${amount}) with Razorpay refund ${refundId.trim()}? ` +
      'The order will be cancelled. This does not send any money.'
    )) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data?.session?.access_token) throw Error('Admin session expired. Please sign in again.');
      const response = await fetch(
        (import.meta.env.VITE_REFUND_API_BASE_URL || API_BASE_URL).replace(/\/$/, '') + '/admin/one-time-orders/refunds',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
          body: JSON.stringify({
            action: 'record_razorpay_refund', order_id: String(orderId),
            provider_refund_id: refundId.trim(), reason: reason.trim()
          })
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.recorded !== true || body?.order_id !== String(orderId)) {
        throw Error(body?.error || 'Refund was not recorded. Refresh the orders list.');
      }
      showToast?.('Refund recorded. The order is now ' + body.status + ' and marked Refunded.', 'success');
      setOpen(false);
      setRefundId('');
      setReason('');
      await onDone?.();
    } catch (err) {
      setError(err?.message || 'Refund was not recorded. Refresh the orders list.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)}
      className="text-[10px] text-blue-700 hover:underline font-bold block">
      Already refunded in Razorpay?
    </button>
  );

  return (
    <div className="mt-1 space-y-1 rounded border border-stone-200 bg-white p-2 text-[11px] w-56">
      <p className="text-stone-600">Use this only for a full refund you already made in the Razorpay dashboard.</p>
      <label className="block">Razorpay refund ID
        <input value={refundId} onChange={e => setRefundId(e.target.value)} placeholder="rfnd_..."
          maxLength={60} disabled={busy} className="block w-full rounded border p-1 font-mono" />
      </label>
      <label className="block">Reason
        <input value={reason} onChange={e => setReason(e.target.value)} maxLength={400} disabled={busy}
          className="block w-full rounded border p-1" />
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={busy || !validId || !reason.trim()}
          className="font-semibold text-red-700 disabled:opacity-50">
          {busy ? 'Checking with Razorpay...' : 'Record refund'}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError(''); }} disabled={busy}
          className="text-stone-600">Close</button>
      </div>
    </div>
  );
}

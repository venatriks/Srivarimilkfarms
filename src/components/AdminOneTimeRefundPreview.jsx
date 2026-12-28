import { useState } from 'react';
import { createPortal } from 'react-dom';
import { API_BASE_URL } from '../lib/apiConfig';
import { supabase } from '../lib/supabase';

const validQuantity = value =>
  /^\d+(\.\d{1,3})?$/.test(String(value)) &&
  Number.isFinite(Number(value)) &&
  Number(value) > 0 &&
  Number(value) <= 1000000;

const money = value =>
  Number.isSafeInteger(value) && value >= 0
    ? new Intl.NumberFormat('en-IN', {
      style: 'currency', currency: 'INR'
    }).format(value / 100)
    : 'Unavailable';

export default function AdminOneTimeRefundPreview({ orderId, productId, refundId, settlementOnly = false, onChanged, localMock = false, defaultQuantity, productName, orderNumber }) {
  const [open, setOpen] = useState(false);
  const [selectedQuantity, setSelectedQuantity] = useState(
    validQuantity(defaultQuantity) ? String(Number(defaultQuantity)) : '1'
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [customerConfirmed, setCustomerConfirmed] = useState(false);
  const [outcome, setOutcome] = useState('');

  const mockMode = import.meta.env.DEV && localMock === true;

  async function preview() {
    if (localMock) {
      if (!mockMode) return;
      const q = Number(selectedQuantity);
      setResult(null); setCustomerConfirmed(false); setError(''); setOutcome('');
      if (!validQuantity(selectedQuantity)) { setError('Select a valid positive quantity.'); return; }
      setResult({ captured_paise: 27000, quantity: q, remaining_quantity: 3, preview_refund_paise: Math.round(q * 9000), provider_refunded_paise: 0, removal_enabled: true, preview_checks_passed: true, order_status: 'Confirmed', blockers: [] });
      return;
    }
    if (busy || !orderId || !productId || !validQuantity(selectedQuantity)) return;
    setBusy(true);
    setResult(null);
    setCustomerConfirmed(false);
    setError('');
    setOutcome('');
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data?.session?.access_token) {
        throw Error('Admin session expired. Please sign in again.');
      }

      const response = await fetch(
        (import.meta.env.VITE_REFUND_API_BASE_URL || API_BASE_URL).replace(/\/$/, '') + '/admin/one-time-orders/refunds',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + data.session.access_token
          },
          body: JSON.stringify({
            action: 'preview',
            order_id: String(orderId),
            product_id: String(productId), quantity: Number(selectedQuantity)
          })
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) throw Error(body?.error || 'Refund preview unavailable');
      if (
        body?.order_id !== String(orderId) ||
        body?.product_id !== String(productId) ||
        body?.currency !== 'INR' || body?.quantity !== Number(selectedQuantity)
      ) throw Error('Refund preview does not match this order item');

      setResult(body);
    } catch (err) {
      setError(err?.message || 'Refund preview unavailable');
    } finally {
      setBusy(false);
    }
  }

  async function removeItem() {
    if (localMock) return;
    if (
      busy || !customerConfirmed || !reason.trim() || reason.trim().length > 400 ||
      result?.removal_enabled !== true ||
      result?.preview_checks_passed !== true ||
      result?.refund_review_id ||
      !['Confirmed', 'Processing', 'In Transit'].includes(result?.order_status)
    ) return;

    if (!window.confirm(
      `Cancel ${result.quantity} unit(s) and initiate a refund of ${money(result.preview_refund_paise)}? Cancelling all remaining items will cancel the order.`
    )) return;

    setBusy(true);
    setError('');
    setOutcome('');
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data?.session?.access_token) {
        throw Error('Admin session expired. Please sign in again.');
      }
      const response = await fetch(
        (import.meta.env.VITE_REFUND_API_BASE_URL || API_BASE_URL).replace(/\/$/, '') +
        '/admin/one-time-orders/refunds',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + data.session.access_token
          },
          body: JSON.stringify({
            action: 'remove', order_id: String(orderId),
            product_id: String(productId), reason: reason.trim(), customer_confirmed: customerConfirmed,
            quantity: result.quantity, reviewed_refund: result.reviewed_refund
          })
        }
      );
      const body = await response.json().catch(() => null);
      if (
        !response.ok || body?.order_id !== String(orderId) ||
        body?.product_id !== String(productId) ||
        body?.item_removed !== true ||
        typeof body?.refund_review_id !== 'string' ||
        typeof body?.status !== 'string'
      ) throw Error('Removal outcome not confirmed. Refresh the preview before taking further action.');

      setOutcome('Item removed. Refund status: ' + body.status +
        (body.settlement ? ' · Settlement: ' + body.settlement : '') +
        '. Refresh order details before further action.');
      onChanged?.();
      setReason('');
      setOpen(false);
    } catch (err) {
      setError(err?.message || 'Removal outcome not confirmed. Refresh order details; do not repeat removal blindly.');
      onChanged?.();
    } finally {
      setResult(null);
      setBusy(false);
    }
  }

  async function recover() {
    if (localMock) return;
    if (busy || !refundId) return;
    if (!window.confirm(
      settlementOnly
        ? 'Recheck the processed refund and retry order settlement?'
        : 'Check this refund with Razorpay. If confirmation never started, this may initiate the refund. Continue?'
    )) return;
    setBusy(true);
    setError('');
    setOutcome('');
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data?.session?.access_token) {
        throw Error('Admin session expired. Please sign in again.');
      }
      const response = await fetch(
        (import.meta.env.VITE_REFUND_API_BASE_URL || API_BASE_URL).replace(/\/$/, '') +
        '/admin/one-time-orders/refunds',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + data.session.access_token
          },
          body: JSON.stringify({
            action: settlementOnly ? 'settle' : 'reconcile', order_id: String(orderId),
            product_id: String(productId), refund_id: String(refundId)
          })
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.refund_id !== String(refundId)) {
        throw Error(body?.error || 'Recovery outcome unavailable. Do not resubmit the refund.');
      }
      setOutcome('Refund status: ' + body.status +
        (body.result ? ' · ' + body.result : '') +
        (body.settlement ? ' · Settlement: ' + body.settlement : ''));
      onChanged?.();
    } catch (err) {
      setError(err?.message || 'Recovery unavailable. Do not resubmit.');
    } finally {
      setBusy(false);
    }
  }

  if (refundId) return (
    <div className="mt-1 text-xs">
      <button type="button" onClick={recover} disabled={busy}
        className="font-semibold text-blue-700 underline disabled:opacity-50">
        {busy ? 'Checking…' : settlementOnly ? 'Retry order settlement' : 'Recover / reconcile refund'}
      </button>
      {outcome && <p role="status">{outcome}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );

  const close = () => {
    if (busy) return;
    setOpen(false); setResult(null); setCustomerConfirmed(false); setError(''); setReason('');
  };

  if (!open) return (
    <div className="mt-1 text-xs">
      <button type="button" onClick={() => { setOutcome(''); setOpen(true); }}
        className="font-semibold text-blue-700 hover:underline">
        Cancel item and refund
      </button>
      {outcome && <p role="status" className="mt-1 text-stone-700">{outcome}</p>}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4"
      role="dialog" aria-modal="true" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 text-sm shadow-2xl space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#042B1B]">Cancel item and refund</h3>
            <p className="text-xs text-stone-500">{[orderNumber, productName].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={close} disabled={busy} aria-label="Close"
            className="text-xl leading-none text-stone-500 hover:text-stone-800 disabled:opacity-50">×</button>
        </div>
          <label className="block">Quantity to cancel (litres or kg, not packs)
            <input type="number" min="0.001" step="0.001" value={selectedQuantity} disabled={busy}
              onChange={e => { setSelectedQuantity(e.target.value); setResult(null); setCustomerConfirmed(false); setOutcome(''); setError(''); }}
              className="block w-32 rounded border p-2" />
          </label>
          <button type="button" onClick={preview} disabled={busy || !validQuantity(selectedQuantity)}
            className="mt-1 rounded-lg bg-[#042B1B] px-4 py-2 font-semibold text-white disabled:opacity-50">
            {busy ? 'Checking…' : 'Preview refund'}
          </button>
          {outcome && <p role="status" className="mt-1 text-stone-700">{outcome}</p>}
          {error && <p role="alert" className="mt-1 text-red-700">{error}</p>}
          {result && (
            <div className="mt-2 space-y-1 rounded-lg border border-stone-200 bg-stone-50 p-3">
              <p>Captured: {money(result.captured_paise)}</p>
              <p>Quantity selected: {result.quantity} of {result.remaining_quantity} remaining</p>
              <p>Item refund preview: {money(result.preview_refund_paise)}</p>
              <p>Already refunded by provider: {money(result.provider_refunded_paise)}</p>
              <p>{result.refund_review_id ? 'Refund review exists' : 'No refund review created'}</p>
              {Array.isArray(result.blockers) && result.blockers.map((message, i) => (
                <p key={i} className="text-amber-800">{String(message)}</p>
              ))}
              {result.removal_enabled === true &&
                result.preview_checks_passed === true &&
                !result.refund_review_id &&
                ['Confirmed', 'Processing', 'In Transit'].includes(result.order_status) && (
                  <div className="space-y-1">
                    <label className="block">
                      Removal reason
                      <input value={reason} onChange={e => setReason(e.target.value)}
                        maxLength={400} disabled={busy}
                        className="block w-full rounded border p-1" />
                    </label>
                    <label className="block"><input type="checkbox" checked={customerConfirmed} onChange={e => setCustomerConfirmed(e.target.checked)} disabled={busy} /> I contacted the customer and they approved this item cancellation and the displayed refund amount.</label>
                    <button type="button" onClick={removeItem}
                      disabled={localMock || busy || !customerConfirmed || !reason.trim()}
                      className="mt-1 w-full rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                      {mockMode ? 'Mock only — submission disabled' : 'Cancel selected quantity and initiate refund'}
                    </button>
                  </div>
                )}
              <p className="text-stone-600">Preview does not submit a refund. Removing the item initiates its refund automatically.</p>
            </div>
          )}
      </div>
    </div>,
    document.body
  );
}
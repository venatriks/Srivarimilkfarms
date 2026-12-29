import { useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { activeDeliveryAgents } from './OneTimeOrderAgent';

const SLOTS = ['6:30 AM - 8:30 AM', '6:30 PM - 8:00 PM'];

const istToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const shiftDate = (isoDate, days) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const validQuantity = value =>
  /^\d+(\.\d{1,3})?$/.test(String(value)) && Number(value) > 0;

// Adds an extra delivery to a postpaid milk or curd subscription, for example when the customer
// asked for one on a day the plan would not deliver. A delivery marked as already delivered takes
// the stock out and counts in the postpaid bill. The plan's own schedule does not change.
export default function AdminExtraDelivery({ subscription, employees, onDone, showToast }) {
  const today = istToday();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState(subscription.deliverySlot && SLOTS.includes(subscription.deliverySlot)
    ? subscription.deliverySlot : SLOTS[0]);
  const [qty, setQty] = useState(String(subscription.quantity ?? ''));
  const [delivered, setDelivered] = useState(false);
  const [agent, setAgent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isPast = date < today;
  const max = Number(subscription.quantity) || 0;
  const valid = date >= shiftDate(today, -7) && date <= shiftDate(today, 7) &&
    validQuantity(qty) && Number(qty) <= max && (!isPast || delivered) && agent;

  async function save() {
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      const { error: rpcError } = await supabase.rpc('smf_admin_add_extra_delivery', {
        p_subscription_id: subscription.id,
        p_delivery_date: date,
        p_delivery_slot: slot,
        p_quantity: Number(qty),
        p_already_delivered: delivered,
        p_assigned_employee_id: agent
      });
      if (rpcError) throw rpcError;
      showToast?.(delivered
        ? 'Extra delivery recorded as delivered. It counts in the postpaid bill.'
        : 'Extra delivery added to the roster.', 'success');
      setOpen(false);
      await onDone?.();
    } catch (err) {
      setError(err?.message || 'The extra delivery was not added.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return (
    <button type="button" onClick={() => { setDate(today); setDelivered(false); setAgent(''); setError(''); setOpen(true); }}
      className="inline-flex items-center gap-1 whitespace-nowrap px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold shadow-sm hover:bg-emerald-800">
      + Add extra delivery
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true"
      onClick={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 text-sm shadow-2xl space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#042B1B]">Add extra delivery</h3>
            <p className="text-xs text-stone-500">
              {[subscription.customerName, subscription.productName, subscription.subscriptionNumber].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Close"
            className="text-xl leading-none text-stone-500 hover:text-stone-800 disabled:opacity-50">×</button>
        </div>
        <label className="block">Date
          <input type="date" value={date} min={shiftDate(today, -7)} max={shiftDate(today, 7)} disabled={busy}
            onChange={e => { setDate(e.target.value); if (e.target.value < today) setDelivered(true); }}
            className="block w-full rounded border p-2" />
        </label>
        <label className="block">Slot
          <select value={slot} onChange={e => setSlot(e.target.value)} disabled={busy} className="block w-full rounded border p-2">
            <option value={SLOTS[0]}>Morning: {SLOTS[0]}</option>
            <option value={SLOTS[1]}>Evening: {SLOTS[1]}</option>
          </select>
        </label>
        <label className="block">Quantity (litres, not packs). Up to {max}
          <input type="number" min="0.001" step="0.001" max={max} value={qty} disabled={busy}
            onChange={e => setQty(e.target.value)} className="block w-32 rounded border p-2" />
        </label>
        <label className="block">Delivery agent
          <select value={agent} onChange={e => setAgent(e.target.value)} disabled={busy} className="block w-full rounded border p-2">
            <option value="">Choose a delivery agent</option>
            {activeDeliveryAgents(employees).filter(e => e.status === 'Active').map(e => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </label>
        {!activeDeliveryAgents(employees).some(e => e.status === 'Active') && (
          <p role="alert" className="text-amber-800">No active delivery agent yet. Add one under Employees first.</p>
        )}
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={delivered} disabled={busy || isPast}
            onChange={e => setDelivered(e.target.checked)} className="mt-1" />
          <span>Already delivered{isPast ? ' (required for a past date)' : ''}. Stock is taken out and it counts in the postpaid bill.</span>
        </label>
        <p className="text-xs text-stone-600">
          The plan's own schedule does not change. Not delivered yet? Leave the box unticked and it appears on the roster for that day.
        </p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button type="button" onClick={save} disabled={busy || !valid}
          className="w-full rounded-lg bg-[#042B1B] px-4 py-2 font-semibold text-white disabled:opacity-50">
          {busy ? 'Saving…' : delivered ? 'Record delivered extra delivery' : 'Add to roster'}
        </button>
      </div>
    </div>,
    document.body
  );
}

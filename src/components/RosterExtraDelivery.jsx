import { useState } from 'react';
import AdminExtraDelivery from './AdminExtraDelivery';

export const canAddExtraDelivery = s =>
  s && !s.adminRemovedAt && s.approvalStatus === 'Approved' && s.billingType === 'postpaid' &&
  ['Active', 'Paused'].includes(s.status) && !['p2', 'p3', 'p5'].includes(s.productId);

// Roster section: pick a postpaid milk or curd subscription and add an extra delivery to it.
export default function RosterExtraDelivery({ subscriptions, employees, onDone, showToast }) {
  const eligible = (subscriptions || []).filter(canAddExtraDelivery);
  const [selectedId, setSelectedId] = useState('');
  const selected = eligible.find(s => s.id === selectedId);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3" aria-label="Extra delivery">
      <div>
        <h4 className="text-sm font-bold text-[#042B1B]">Extra Delivery</h4>
        <p className="text-xs text-stone-600">
          Add a delivery outside a customer's plan schedule, for example on a rest day or when they asked for one after resuming.
          For postpaid cow milk, buffalo milk and curd plans.
        </p>
      </div>
      {eligible.length === 0 ? (
        <p className="text-xs text-stone-600">No approved postpaid milk or curd subscription yet.</p>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <select
            value={selectedId}
            onChange={e => setSelectedId(e.target.value)}
            aria-label="Subscription for the extra delivery"
            className="w-full sm:w-96 px-3 py-2 bg-white rounded-xl border border-stone-300 text-xs font-semibold text-[#042B1B] focus:outline-none"
          >
            <option value="">Choose a customer's subscription</option>
            {eligible.map(s => (
              <option key={s.id} value={s.id}>
                {[s.customerName || 'Customer', s.productName, `${s.quantity} L`, s.subscriptionNumber, s.status === 'Paused' ? 'Paused' : null]
                  .filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
          {selected ? (
            <AdminExtraDelivery key={selected.id} subscription={selected} employees={employees} showToast={showToast} onDone={onDone} />
          ) : (
            <button type="button" disabled
              className="inline-flex items-center gap-1 whitespace-nowrap px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold opacity-50">
              + Add extra delivery
            </button>
          )}
        </div>
      )}
    </section>
  );
}

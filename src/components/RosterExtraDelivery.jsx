import { useState } from 'react';
import AdminExtraDelivery from './AdminExtraDelivery';

export const canAddExtraDelivery = s =>
  s && !s.adminRemovedAt && s.approvalStatus === 'Approved' && s.billingType === 'postpaid' &&
  ['Active', 'Paused'].includes(s.status) && !['p2', 'p3', 'p5'].includes(s.productId);

const label = s => [s.customerName || 'Customer', s.productName, `${s.quantity} L`, s.subscriptionNumber,
  s.status === 'Paused' ? 'Paused' : null].filter(Boolean).join(' · ');

const digits = v => String(v || '').replace(/\D/g, '');

// Roster section: search a postpaid milk or curd subscription by name, phone or subscription number,
// then add an extra delivery to it.
export default function RosterExtraDelivery({ subscriptions, employees, onDone, showToast }) {
  const eligible = (subscriptions || []).filter(canAddExtraDelivery);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const selected = eligible.find(s => s.id === selectedId);

  const q = query.trim().toLowerCase();
  const qDigits = digits(query);
  const matches = q.length < 2 ? [] : eligible.filter(s =>
    (s.customerName || '').toLowerCase().includes(q) ||
    (s.customerEmail || '').toLowerCase().includes(q) ||
    (s.subscriptionNumber || '').toLowerCase().includes(q) ||
    (qDigits.length >= 3 && digits(s.customerPhone).includes(qDigits))
  ).slice(0, 8);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3" aria-label="Extra delivery">
      <div>
        <h4 className="text-sm font-bold text-[#042B1B]">Extra Delivery</h4>
        <p className="text-xs text-stone-600">
          Add a delivery outside a customer's plan schedule, for example on a rest day or when they asked for one after resuming.
          For postpaid cow milk, buffalo milk and curd plans.
        </p>
      </div>
      {selected ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="text-xs font-semibold text-[#042B1B] bg-white border border-emerald-300 rounded-xl px-3 py-2">{label(selected)}</span>
          <AdminExtraDelivery key={selected.id} subscription={selected} employees={employees} showToast={showToast}
            onDone={async () => { setSelectedId(''); setQuery(''); await onDone?.(); }} />
          <button type="button" onClick={() => setSelectedId('')} className="text-xs font-semibold text-stone-600 hover:underline">
            Change customer
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search customer name, phone or SMF-SUB number"
            aria-label="Search subscriber for the extra delivery"
            className="w-full sm:w-96 px-3 py-2 bg-white rounded-xl border border-stone-300 text-xs text-[#042B1B] focus:outline-none focus:border-[#042B1B]"
          />
          {q.length >= 2 && (
            matches.length === 0 ? (
              <p className="text-xs text-stone-600">No postpaid milk or curd subscription matches.</p>
            ) : (
              <ul className="w-full sm:w-96 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white" role="listbox">
                {matches.map(s => (
                  <li key={s.id}>
                    <button type="button" role="option" aria-selected="false" onClick={() => setSelectedId(s.id)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-emerald-50">
                      <span className="font-semibold text-[#042B1B]">{label(s)}</span>
                      {s.customerPhone && <span className="block text-stone-500">{s.customerPhone}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
          <p className="text-[11px] text-stone-500">{eligible.length} postpaid milk and curd subscriptions can get an extra delivery.</p>
        </div>
      )}
    </section>
  );
}

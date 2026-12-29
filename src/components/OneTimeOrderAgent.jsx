import { useState } from 'react';
import { supabase } from '../lib/supabase';

export const activeDeliveryAgents = (employees, keepId) =>
  (employees || []).filter(e =>
    e.category === 'Delivery Agent' && (e.status === 'Active' || e.id === keepId));

export const agentName = (employees, id) => {
  if (!id) return '';
  const e = (employees || []).find(x => x.id === id);
  return e ? e.name : 'Assigned employee unavailable';
};

// Delivery agent picker for a one-time order. The agent is required before the order can be
// marked In Transit or Delivered, and can not be changed once the order is delivered or cancelled.
export default function OneTimeOrderAgent({ order, employees, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const locked = ['Delivered', 'Cancelled'].includes(order.status);
  const agents = activeDeliveryAgents(employees, order.assignedEmployeeId);

  async function change(value) {
    if (busy || locked) return;
    setBusy(true);
    const { error } = await supabase.rpc('smf_admin_set_one_time_agent', {
      p_order_id: String(order.id), p_employee_id: value || null
    });
    setBusy(false);
    if (error) { showToast?.(error.message || 'Unable to assign the delivery agent.', 'error'); return; }
    showToast?.(value ? `Delivery agent assigned: ${agentName(employees, value)}` : 'Delivery agent removed.', 'success');
    await onDone?.();
  }

  if (locked) return (
    <div className="mt-2 text-[11px] text-stone-600">
      Agent: <strong>{agentName(employees, order.assignedEmployeeId) || 'Not assigned'}</strong>
    </div>
  );

  return (
    <label className="mt-2 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
      Delivery agent
      <select
        value={order.assignedEmployeeId || ''}
        disabled={busy}
        onChange={e => change(e.currentTarget.value)}
        aria-label={`Delivery agent for ${order.orderNumber || order.id}`}
        className={`mt-1 block w-full px-2 py-1 rounded-lg border text-[11px] font-semibold normal-case tracking-normal focus:outline-none ${order.assignedEmployeeId ? 'bg-stone-50 border-stone-300 text-[#042B1B]' : 'bg-amber-50 border-amber-300 text-amber-900'}`}
      >
        <option value="">Not assigned</option>
        {agents.map(e => (
          <option key={e.id} value={e.id}>
            {e.name}{e.status !== 'Active' ? ` (${e.status || 'inactive'})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

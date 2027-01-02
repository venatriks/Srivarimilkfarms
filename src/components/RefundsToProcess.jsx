import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const money = paise => `₹${(Number(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
const coinText = row => Number(row.coins_back) > 0 ? `${Number(row.coins_back).toLocaleString('en-IN')} Srivari Coins` : '';
// Money and coins of a refund, for example "₹1,250.00 + 1,000 Srivari Coins".
const refundText = row => [Number(row.amount_paise) > 0 || !coinText(row) ? money(row.amount_paise) : '', coinText(row)].filter(Boolean).join(' + ');
const when = value => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—';
const STATUS = {
  pending_review: 'Waiting for review',
  approved: 'Approved, refund not sent yet',
  rejected: 'Not approved',
  refunded: 'Refunded'
};
const button = 'rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ';

function RefundIdForm({ busy, onSave }) {
  const [id, setId] = useState('');
  const valid = /^rfnd_[A-Za-z0-9]+$/.test(id.trim());
  return (
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (valid) onSave(id.trim()); }}>
      <input aria-label="Razorpay refund ID" placeholder="rfnd_…" value={id} onChange={e => setId(e.target.value)}
        className="border border-stone-300 rounded-lg px-2 py-1.5 text-xs w-44" />
      <button disabled={busy || !valid} className={button + 'bg-[#042B1B] text-white'}>Mark refunded</button>
    </form>
  );
}

// This screen records decisions. Money is sent from the Razorpay dashboard.
export default function RefundsToProcess({ users, products, showToast }) {
  const [state, setState] = useState({ loading: true, error: '', subscriptions: [], late: [] });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    const [refunds, late] = await Promise.all([
      supabase.from('smf_subscription_refunds').select('*, subscriptions(product_id)')
        .order('created_at', { ascending: false }).limit(200),
      supabase.rpc('smf_admin_late_payments')
    ]);
    const error = refunds.error || late.error;
    if (error) console.error('Refund list failed', error);
    setState({
      loading: false,
      error: error ? 'Unable to load refunds. Please retry.' : '',
      subscriptions: refunds.data || [],
      late: late.data || []
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(call, message) {
    setBusy(true);
    try {
      const { error } = await call();
      if (error) throw error;
      showToast(message, 'success');
    } catch (error) {
      console.error('Refund action failed', error);
      showToast(error.message || 'Refund action failed. Please refresh.', 'error');
    } finally {
      setBusy(false);
      load();
    }
  }

  const decide = (row, action, extra, message) => run(
    () => supabase.rpc('smf_admin_decide_subscription_refund', { p_id: row.id, p_action: action, ...extra }),
    message
  );

  function approve(row) {
    const coinsOnly = Number(row.amount_paise) === 0 && coinText(row);
    if (window.confirm(`Approve a refund of ${refundText(row)}?`)) {
      decide(row, 'approve', {}, coinsOnly ? 'Refund approved. The coins are back with the customer.' : 'Refund approved. Now send it in Razorpay.');
    }
  }

  function reject(row) {
    const note = window.prompt('Reason shown to the customer:');
    if (note?.trim()) decide(row, 'reject', { p_note: note.trim() }, 'Refund marked as not approved.');
  }

  const customer = id => users.find(u => u.id === id) || {};
  const product = id => products.find(p => p.id === id)?.name || id || 'Subscription';
  const openLate = state.late.filter(r => !r.provider_refund_id);

  return (
    <section className="bg-white rounded-3xl border border-stone-200 p-5 space-y-5 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[#042B1B]">Refunds to Process</h2>
        <button type="button" onClick={load} disabled={state.loading || busy} className={button + 'border border-stone-300'}>Refresh</button>
      </div>
      <p className="text-sm text-stone-600">
        Send the refund in the Razorpay dashboard first, then enter its refund ID here. This screen does not move money.
      </p>

      {state.loading ? <p>Loading refunds…</p> : state.error ? <p role="alert">{state.error}</p> : (
        <>
          <div className="space-y-3">
            <h3 className="font-bold text-[#042B1B]">Cancelled prepaid subscriptions</h3>
            {!state.subscriptions.length && <p className="text-sm text-stone-500">No prepaid cancellations.</p>}
            {state.subscriptions.map(r => (
              <article key={r.id} className="border border-stone-200 rounded-2xl p-4 text-sm space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{customer(r.customer_id).name || 'Customer'} · {product(r.subscriptions?.product_id)}</strong>
                  <strong>{refundText(r)}</strong>
                </div>
                {coinText(r) && r.status !== 'refunded' && r.status !== 'rejected' && (
                  <p className="text-stone-600">{Number(r.amount_paise) > 0
                    ? `Send only ${money(r.amount_paise)} in Razorpay. The coins go back by themselves when you enter the refund ID.`
                    : 'No money to send. The coins go back when you approve.'}</p>
                )}
                <p className="text-stone-600">
                  {customer(r.customer_id).phone || 'No phone'} · {r.unused_deliveries} of {r.covered_deliveries} deliveries unused · {when(r.created_at)}
                </p>
                <p className="text-stone-600 break-all">
                  Razorpay payment: {r.provider_payment_id || 'shown after approval'}
                  {r.provider_refund_id && ` · Refund: ${r.provider_refund_id}`}
                </p>
                <p className="font-semibold">{STATUS[r.status] || r.status}{r.note && `: ${r.note}`}</p>
                {r.status === 'pending_review' && (
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className={button + 'bg-[#042B1B] text-white'} onClick={() => approve(r)}>Approve</button>
                    <button type="button" disabled={busy} className={button + 'border border-red-300 text-red-700'} onClick={() => reject(r)}>Reject</button>
                  </div>
                )}
                {r.status === 'approved' && (
                  <RefundIdForm busy={busy} onSave={id => decide(r, 'mark_refunded', { p_provider_refund_id: id }, 'Refund recorded.')} />
                )}
              </article>
            ))}
          </div>

          <div className="space-y-3">
            <h3 className="font-bold text-[#042B1B]">Payments received after the order closed</h3>
            {!openLate.length && <p className="text-sm text-stone-500">No late payments waiting.</p>}
            {openLate.map(r => (
              <article key={r.id} className="border border-stone-200 rounded-2xl p-4 text-sm space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{r.order_number || r.order_id} · {r.customer_name}</strong>
                  <strong>{money(r.amount_paise)}</strong>
                </div>
                <p className="text-stone-600 break-all">{r.customer_phone} · {r.provider_payment_id} · {when(r.created_at)}</p>
                <RefundIdForm busy={busy} onSave={id => run(
                  () => supabase.rpc('smf_admin_resolve_late_payment', { p_id: r.id, p_provider_refund_id: id }),
                  'Late payment resolved.'
                )} />
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function CustomerRefundStatus({ userId, refreshKey }) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await supabase.from('smf_subscription_refunds').select('*')
        .eq('customer_id', userId).order('created_at', { ascending: false });
      if (error) console.warn('Refund status unavailable', error.code);
      if (active) setRows(data || []);
    })();
    return () => { active = false; };
  }, [userId, refreshKey]);

  if (!rows.length) return null;

  return (
    <section className="bg-white rounded-3xl p-6 border border-[#0F3E2E]/10 shadow-md space-y-3 text-sm">
      <h3 className="font-serif-display text-xl font-bold text-[#0F3E2E]">Subscription Refunds</h3>
      {rows.map(r => (
        <div key={r.id} className="flex flex-wrap justify-between gap-2 border-t border-stone-100 pt-3">
          <span>
            {r.unused_deliveries} unused deliveries · {when(r.created_at)}
            <span className="block text-stone-600">{STATUS[r.status] || r.status}{r.note && `: ${r.note}`}</span>
          </span>
          <strong>{refundText(r)}</strong>
        </div>
      ))}
    </section>
  );
}

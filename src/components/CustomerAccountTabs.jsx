import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { useApp } from '../context/AppContext';
import { fetchOrderPacks, packsText } from '../lib/orderPacks.mjs';

const field = 'w-full border border-stone-300 rounded-xl p-3 bg-white mt-1';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CustomerProfile() {
  const { user, setUser } = useApp();
  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [address, setAddress] = useState(user.address || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const emailChanged = email.trim().toLowerCase() !== String(user.email || '').toLowerCase();

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    const notes = [];
    try {
      if (name.trim() !== (user.name || '') || address.trim() !== (user.address || '')) {
        const { data, error } = await supabase
          .from('profiles')
          .update({ name: name.trim(), address: address.trim() })
          .eq('id', user.id)
          .select('name,address')
          .single();
        if (error) throw error;
        setUser(previous => (previous?.id === user.id ? { ...previous, ...data } : previous));
        notes.push('Profile saved. The new address applies to future orders only.');
      }
      if (emailChanged) {
        if (!EMAIL.test(email.trim())) throw new Error('Please enter a valid email address.');
        const { error } = await supabase.auth.updateUser(
          { email: email.trim() },
          { emailRedirectTo: `${window.location.origin}/dashboard` }
        );
        if (error) throw error;
        notes.push(`We sent a confirmation link to ${email.trim()}. Your email changes after you click it.`);
      }
      setMessage(notes.join(' ') || 'Nothing to change.');
    } catch (err) {
      setMessage(err.message || 'Unable to save profile');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-xl bg-white border border-[#0F3E2E]/10 shadow-md rounded-3xl p-6 space-y-4">
      <h2 className="font-serif-display text-xl font-bold text-[#0F3E2E]">My Profile</h2>
      <label className="block text-sm font-semibold">Full name
        <input className={field} required maxLength={150} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="block text-sm font-semibold">Email
        <input className={field} type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      {emailChanged && (
        <p className="text-xs text-stone-500">You will need to confirm the new address from your inbox. You keep signing in with your current email until then.</p>
      )}
      <label className="block text-sm font-semibold">Mobile number
        <input className={`${field} bg-stone-100 text-stone-500`} readOnly value={user.phone || ''} />
      </label>
      <p className="text-xs text-stone-500">To change your mobile number, please contact us.</p>
      <label className="block text-sm font-semibold">Delivery address
        <textarea className={field} required maxLength={1000} rows={3} value={address} onChange={e => setAddress(e.target.value)} />
      </label>
      <p className="text-xs text-stone-500">Existing orders and subscriptions keep their address.</p>
      <button
        disabled={busy || !name.trim() || !address.trim() || !email.trim()}
        className="bg-[#0F3E2E] text-white rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save Changes'}
      </button>
      <p role="status" className="text-sm">{message}</p>
    </form>
  );
}

const IST = 'Asia/Kolkata';
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
const dateLabel = value => {
  if (!value) return '—';
  const [y, m, d] = String(value).slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
};
const timeLabel = value => {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST, day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true
  }).formatToParts(new Date(value));
  const get = type => parts.find(p => p.type === type)?.value || '';
  return `${get('day')}-${get('month')}-${get('year')}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
};
const money = v => (v != null && Number.isFinite(Number(v)) ? `₹${Number(v).toFixed(2)}` : '—');
const FINISHED = ['Delivered', 'Cancelled'];

const ORDER_STEPS = [
  { label: 'Order placed', statuses: [] },
  { label: 'Confirmed', statuses: ['Confirmed', 'Processing'] },
  { label: 'Out for delivery', statuses: ['In Transit'] },
  { label: 'Delivered', statuses: ['Delivered'] }
];
const DELIVERY_STEPS = [
  { label: 'Scheduled', statuses: [] },
  { label: 'Out for delivery', statuses: ['In Transit'] },
  { label: 'Delivered', statuses: ['Delivered'] }
];

function Tracking({ entry }) {
  const steps = entry.kind === 'order' ? ORDER_STEPS : DELIVERY_STEPS;
  const reached = steps.reduce((last, step, i) => (step.statuses.includes(entry.status) ? i : last), 0);
  const when = step => {
    if (!step.statuses.length) return entry.createdAt;
    return entry.tracking.find(t => step.statuses.includes(t.status))?.happened_at || null;
  };
  if (entry.status === 'Cancelled') {
    const at = entry.tracking.find(t => t.status === 'Cancelled')?.happened_at;
    return (
      <p className="text-sm font-semibold text-red-700">
        Cancelled{at ? ` on ${timeLabel(at)}` : ''}{entry.reason ? `: ${entry.reason}` : ''}
      </p>
    );
  }
  return (
    <ol className="flex flex-wrap gap-y-2 text-xs">
      {steps.map((step, i) => {
        const done = i <= reached;
        const at = done ? when(step) : null;
        return (
          <li key={step.label} className="flex items-start">
            <span className={`mt-0.5 h-3 w-3 rounded-full shrink-0 ${done ? 'bg-emerald-600' : 'bg-stone-300'}`} />
            <span className="ml-1.5 mr-3">
              <span className={`block font-semibold ${done ? 'text-[#0F3E2E]' : 'text-stone-400'}`}>{step.label}</span>
              {at && <span className="block text-[10px] text-stone-500">{timeLabel(at)}</span>}
            </span>
            {i < steps.length - 1 && <span className={`mt-1.5 mr-3 h-0.5 w-6 ${i < reached ? 'bg-emerald-600' : 'bg-stone-300'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

const OPEN = ['Confirmed', 'Processing', 'In Transit'];

function CancelItemDialog({ entry, line, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const immediate = entry.paymentMethod === 'Cash on Delivery' && entry.payment === 'Pending' && entry.status === 'Confirmed';
  const online = entry.paymentMethod === 'Razorpay';

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('smf_customer_cancel_one_time_item', {
        p_order_id: String(entry.id), p_product_id: String(line.productId), p_reason: reason.trim() || null
      });
      if (rpcError) throw rpcError;
      onDone(data?.result === 'cancelled'
        ? (data.order_cancelled ? 'Item cancelled. That was the last item, so the whole order is cancelled.' : 'Item cancelled. You will not be charged for it.')
        : 'Request sent. We will confirm the cancellation shortly.');
    } catch (err) {
      setError(err.message || 'Unable to cancel this item');
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true"
      onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-3 text-sm">
        <h3 className="font-serif-display text-lg font-bold text-[#0F3E2E]">Cancel this item?</h3>
        <p className="font-semibold text-stone-800">{line.text}</p>
        <p className="text-stone-600">
          {immediate
            ? 'This item will be removed from your order now, and the amount to pay on delivery goes down.'
            : online
              ? 'We will review your request. Once approved, the amount for this item is refunded to your original payment method, usually within 5-7 working days.'
              : 'Your order is already being prepared, so we will review your request and confirm.'}
        </p>
        <label className="block font-semibold">Reason (optional)
          <input className={field} maxLength={400} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={submit} disabled={busy}
            className="flex-1 rounded-xl bg-red-700 px-4 py-3 font-bold text-white disabled:opacity-50">
            {busy ? 'Please wait…' : immediate ? 'Cancel item' : 'Request cancellation'}
          </button>
          <button type="button" onClick={onClose} disabled={busy}
            className="flex-1 rounded-xl border border-stone-300 px-4 py-3 font-bold text-stone-700 disabled:opacity-50">Keep item</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function OrderLine({ entry, line, onChanged }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const removed = line.removed >= line.quantity - 0.0005;
  const canCancel = entry.kind === 'order' && line.productId && OPEN.includes(entry.status) && !removed && !line.requested &&
    ((entry.paymentMethod === 'Cash on Delivery' && entry.payment === 'Pending') ||
     (entry.paymentMethod === 'Razorpay' && entry.payment === 'Paid'));
  return (
    <div className="text-sm text-stone-700">
      <span className={removed ? 'line-through text-stone-400' : ''}>{line.text}</span>
      {removed && <span className="ml-2 text-xs font-semibold text-red-700">Cancelled</span>}
      {!removed && line.removed > 0 && <span className="ml-2 text-xs font-semibold text-red-700">{line.removed} cancelled</span>}
      {line.requested && !removed && <span className="ml-2 text-xs font-semibold text-amber-700">Cancellation requested</span>}
      {canCancel && (
        <button type="button" onClick={() => setOpen(true)} className="ml-3 text-xs font-bold text-red-700 underline">Cancel item</button>
      )}
      {note && <p role="status" className="text-xs text-emerald-800">{note}</p>}
      {open && <CancelItemDialog entry={entry} line={line} onClose={() => setOpen(false)}
        onDone={message => { setOpen(false); setNote(message); onChanged(); }} />}
    </div>
  );
}

function OrderCard({ entry, onChanged }) {
  return (
    <article className="bg-white border border-[#0F3E2E]/10 shadow-sm rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <strong className="text-[#0F3E2E]">{entry.title}</strong>
          <span className="block text-xs text-stone-500">{entry.number}</span>
        </div>
        <div className="text-right text-xs text-stone-600">
          <span className="block font-semibold">{entry.kind === 'order' ? 'Ordered' : 'Delivery date'}: {dateLabel(entry.date)}</span>
          <span className="block">{entry.slot}</span>
        </div>
      </div>
      {entry.lines.map((line, i) => typeof line === 'string'
        ? <p key={i} className="text-sm text-stone-700">{line}</p>
        : <OrderLine key={i} entry={entry} line={line} onChanged={onChanged} />)}
      {entry.kind === 'order' && entry.removedValue > 0 && entry.status !== 'Cancelled' && (
        <p className="text-sm text-stone-700">
          {entry.paymentMethod === 'Cash on Delivery'
            ? <>Amount to pay on delivery: <strong>{money(Number(entry.total) - entry.removedValue)}</strong></>
            : <>Cancelled items: {money(entry.removedValue)} (refunded to your original payment method)</>}
        </p>
      )}
      {entry.kind === 'order' && (
        <p className="text-sm">Total <strong>{money(entry.total)}</strong> · {entry.paymentMethod} · Payment {entry.status === 'Cancelled' && entry.payment === 'Pending' ? 'not collected' : String(entry.payment || '—').toLowerCase()}</p>
      )}
      <Tracking entry={entry} />
    </article>
  );
}

function Section({ title, empty, entries, limit, onMore, onChanged }) {
  return (
    <section className="space-y-3">
      <h3 className="font-serif-display text-lg font-bold text-[#0F3E2E]">{title} ({entries.length})</h3>
      {entries.length === 0
        ? <p className="text-sm text-stone-500">{empty}</p>
        : entries.slice(0, limit ?? entries.length).map(e => <OrderCard key={`${e.kind}-${e.id}`} entry={e} onChanged={onChanged} />)}
      {limit != null && entries.length > limit && (
        <button type="button" onClick={onMore} className="text-sm font-bold underline text-[#0F3E2E]">Show more</button>
      )}
    </section>
  );
}

export function CustomerOrders() {
  const { user, products = [], subscriptions = [] } = useApp();
  const [orders, setOrders] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [tracking, setTracking] = useState([]);
  const [changes, setChanges] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [pastLimit, setPastLimit] = useState(10);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    (async () => {
      try {
        const [o, d] = await Promise.all([
          supabase.from('one_time_orders')
            .select('id,order_number,order_date,created_at,items,total_amount,payment_method,payment_status,status,delivery_slot')
            .eq('customer_id', user.id)
            .order('created_at', { ascending: false })
            .limit(100),
          supabase.from('deliveries')
            .select('id,product,quantity,delivery_slot,status,date,delivery_date,created_at,subscription_id,cancellation_reason')
            .eq('customer_id', user.id)
            .order('delivery_date', { ascending: false })
            .limit(100)
        ]);
        if (o.error) throw o.error;
        if (d.error) throw d.error;
        const packs = await fetchOrderPacks(supabase, (o.data || []).map(x => x.id));
        const ids = [...(o.data || []).map(x => String(x.id)), ...(d.data || []).map(x => String(x.id))];
        let rows = [];
        for (let i = 0; i < ids.length; i += 100) {
          const t = await supabase.from('smf_order_tracking')
            .select('source_id,status,happened_at')
            .in('source_id', ids.slice(i, i + 100))
            .order('happened_at', { ascending: true });
          if (t.error) break; // tracking times are optional
          rows = rows.concat(t.data || []);
        }
        const c = await supabase.rpc('smf_my_order_item_changes'); // optional: older databases lack it
        if (!active) return;
        setChanges(c.error ? [] : (c.data || []));
        setOrders((o.data || []).map(x => ({ ...x, packs: packs[x.id] })));
        setDeliveries(d.data || []);
        setTracking(rows);
      } catch (e) {
        if (active) setError(e.message || 'Unable to load orders');
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [user.id, refresh]);

  const groups = useMemo(() => {
    const today = todayIST();
    const productName = id => products.find(p => String(p.id) === String(id))?.name;
    const trackingOf = id => tracking.filter(t => String(t.source_id) === String(id));
    const entries = [
      ...orders.map(o => ({
        kind: 'order',
        id: o.id,
        title: 'One-time order',
        number: o.order_number || o.id,
        date: o.order_date || o.created_at,
        slot: o.delivery_slot,
        status: o.status,
        total: o.total_amount,
        payment: o.payment_status,
        paymentMethod: o.payment_method,
        createdAt: o.created_at,
        tracking: trackingOf(o.id),
        lines: (Array.isArray(o.items) ? o.items : []).map(item => {
          const pid = item.product_id ?? item.productId ?? item.id;
          const packs = packsText(o.packs, pid);
          const mine = changes.filter(c => String(c.order_id) === String(o.id) && String(c.product_id) === String(pid));
          return {
            productId: pid,
            quantity: Number(item.quantity) || 0,
            text: `${item.name || item.product_name || item.productName || productName(pid) || 'Product'} × ${item.quantity}${packs ? ` (${packs})` : ''}`,
            removed: mine.filter(c => c.kind === 'removed').reduce((sum, c) => sum + Number(c.quantity), 0),
            requested: mine.some(c => c.kind === 'request' && c.status === 'open')
          };
        }),
        removedValue: (Array.isArray(o.items) ? o.items : []).reduce((sum, item) => {
          const pid = item.product_id ?? item.productId ?? item.id;
          const qty = changes.filter(c => String(c.order_id) === String(o.id) && String(c.product_id) === String(pid) && c.kind === 'removed')
            .reduce((n, c) => n + Number(c.quantity), 0);
          return sum + qty * (Number(item.price) || 0);
        }, 0),
        sortKey: o.created_at
      })),
      ...deliveries.map(d => {
        const date = String(d.delivery_date || d.date || '').slice(0, 10);
        const plan = subscriptions.find(s => s.id === d.subscription_id);
        return {
          kind: 'delivery',
          id: d.id,
          title: `Subscription delivery · ${productName(d.product) || plan?.productName || 'Milk'}`,
          number: plan?.subscriptionNumber || '',
          date,
          slot: d.delivery_slot,
          status: d.status,
          reason: d.cancellation_reason,
          createdAt: d.created_at,
          tracking: trackingOf(d.id),
          lines: [`Quantity: ${d.quantity}`],
          sortKey: date
        };
      })
    ];
    const finished = e => FINISHED.includes(e.status) || (e.kind === 'delivery' && e.date < today);
    const byDate = (a, b) => String(a.sortKey).localeCompare(String(b.sortKey));
    return {
      current: entries.filter(e => !finished(e) && (e.kind === 'order' || e.date === today)).sort(byDate),
      upcoming: entries.filter(e => !finished(e) && e.kind === 'delivery' && e.date > today).sort(byDate),
      past: entries.filter(finished).sort((a, b) => byDate(b, a))
    };
  }, [orders, deliveries, tracking, products, subscriptions, changes]);

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <h2 className="font-serif-display text-xl sm:text-2xl font-bold text-[#0F3E2E]">My Orders</h2>
        <button type="button" className="text-sm font-bold underline text-[#0F3E2E]" onClick={() => setRefresh(n => n + 1)}>Refresh</button>
      </div>
      {busy ? <p>Loading orders…</p> : error ? <p role="alert">{error}</p> : (
        <>
          <Section title="In progress" empty="Nothing on its way right now." entries={groups.current} onChanged={() => setRefresh(n => n + 1)} />
          <Section title="Upcoming deliveries" empty="No upcoming deliveries scheduled yet. Subscription deliveries appear here the evening before." entries={groups.upcoming} onChanged={() => setRefresh(n => n + 1)} />
          <Section title="Past orders" empty="No past orders yet." entries={groups.past} limit={pastLimit} onMore={() => setPastLimit(n => n + 10)} onChanged={() => setRefresh(n => n + 1)} />
        </>
      )}
    </div>
  );
}

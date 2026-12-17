import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const productTab = 'product-requests';
const names = { p2: 'Ghee', p3: 'Paneer', p5: 'Butter' };
const pending = (r, tab) => tab === productTab ? r.status === 'pending' : r.approval_status === 'Pending' && r.status === 'Paused';
const status = (r, tab) => tab === productTab ? r.status : r.status === 'Cancelled' && r.approval_status !== 'Rejected' ? 'cancelled' : String(r.approval_status || 'unknown').toLowerCase();
export function useApprovalQueues(user, authLoading) {
  const [state, setState] = useState({ owner: null, rows: {}, error: '', loading: true });
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let cancelled = false;
    if (authLoading || user?.role !== 'admin') return;
    setState({ owner: user.id, rows: {}, error: '', loading: true });
    (async () => {
      const { data: session, error } = await supabase.auth.getUser();
      if (error || session?.user?.id !== user.id) throw new Error('Admin session unavailable');
      const read = async (table, columns, filter, order) => {
        const rows = [];
        for (let offset = 0; ; offset += 200) {
          const { data, error } = await filter(supabase.from(table).select(columns)).order(order).range(offset, offset + 199);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 200) return rows;
        }
      };
      const [requests, postpaid, profiles] = await Promise.all([
        read('product_subscription_requests', '*', q => q, 'requested_at'),
        read('subscriptions', 'id,user_id,product_id,quantity,frequency,delivery_slot,status,start_date,price_per_day,created_at,billing_type,plan_days,plan_months,approval_status', q => q.eq('billing_type','postpaid').is('plan_months',null), 'id'),
        read('profiles', 'id,name,email,phone,address', q => q, 'id')
      ]);
      if (!cancelled) setState({ owner: user.id, rows: { [productTab]: requests, 'postpaid-approvals': postpaid }, profiles, error: '', loading: false });
    })().catch(e => { console.error(e); if (!cancelled) setState({ owner: user.id, rows: {}, error: 'Unable to load approval requests. Retry.', loading: false }); });
    return () => { cancelled = true; };
  }, [user?.id, user?.role, authLoading, revision]);
  useEffect(() => {
    if (authLoading || user?.role !== 'admin') return;
    const timer = setInterval(() => setRevision(n => n + 1), 60000);
    return () => clearInterval(timer);
  }, [user?.id, user?.role, authLoading]);
  const current = state.owner === user?.id && user?.role === 'admin' ? state : { rows: {}, loading: true, error: '' };
  return { ...current, refresh, total: current.loading || current.error ? '—' : Object.entries(current.rows).reduce((sum, [tab, rows]) => sum + rows.filter(r => pending(r, tab)).length, 0), count: tab => current.loading || current.error ? '—' : (current.rows[tab] || []).filter(r => pending(r,tab)).length };
}

export function ApprovalQueue({ tab, queues, users, products, showToast }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('pending');
  const [busy, setBusy] = useState(false);
  const isProduct = tab === productTab;
  const rows = queues.rows[tab] || [];
  const customer = r => (queues.profiles || []).find(u => u.id === (isProduct ? r.customer_id : r.user_id)) || users.find(u => u.id === (isProduct ? r.customer_id : r.user_id)) || {};
  const product = r => products.find(p => p.id === r.product_id) || {};
  const name = r => product(r).name || names[r.product_id] || r.product_id;
  const visible = rows.filter(r => (filter === 'all' || status(r,tab) === filter) && [customer(r).name,customer(r).email,customer(r).phone,name(r),r.customer_id,r.user_id].join(' ').toLowerCase().includes(search.toLowerCase()));
  async function decide(r, approve) {
    const reversing = isProduct && !pending(r,tab);
    const question = reversing && !approve
      ? `Withdraw ${name(r)} approval for ${customer(r).name || 'this customer'}? Plans already running continue; new ones are blocked.`
      : `${approve ? 'Approve' : 'Reject'} ${name(r)} request for ${customer(r).name || 'this customer'}?`;
    if (busy || !(pending(r,tab) || reversing) || !window.confirm(question)) return;
    setBusy(true);
    try {
      const result = isProduct ? await supabase.from('product_subscription_requests').update({status: approve ? 'approved' : 'rejected'}).eq('customer_id',r.customer_id).eq('product_id',r.product_id).eq('status',r.status).select('status').single() : await supabase.rpc(approve ? 'approve_customer_subscription' : 'smf_admin_reject_pending_postpaid', {p_subscription_id:r.id});
      if (result.error) throw result.error;
      showToast(approve ? 'Request approved.' : 'Request rejected.', 'success');
      if (!isProduct) window.location.reload(); else queues.refresh();
    } catch(e) { console.error(e); showToast('Decision failed. Refresh and retry.', 'error'); queues.refresh(); }
    finally { setBusy(false); }
  }
  return <section className="bg-white rounded-3xl border border-stone-200 p-5 space-y-4">
    <h3 className="text-xl font-bold text-[#042B1B]">{isProduct ? 'Product Subscription Requests' : 'Postpaid Subscription Approvals'}</h3>
    <p className="text-sm text-stone-600">{isProduct ? 'Product permission for both prepaid and postpaid plans. Decisions can be changed later.' : 'Review daily and alternate-day postpaid plans before activation.'}</p>
    <div className="grid grid-cols-3 gap-2">{['pending','approved','rejected'].map(s => <div key={s} className="border rounded-xl p-3 capitalize">{s}<div className="text-xl font-bold">{queues.loading || queues.error ? '—' : rows.filter(r => status(r,tab) === s).length}</div></div>)}</div>
    <div className="flex flex-wrap gap-2"><input aria-label="Search customer or product" className="border rounded-xl p-2" placeholder="Search customer or product" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Approval status" className="border rounded-xl p-2" value={filter} onChange={e=>setFilter(e.target.value)}>{['pending','approved','rejected','cancelled','all'].map(s=><option key={s} value={s}>{s}</option>)}</select><button className="border rounded-xl px-3" disabled={busy || queues.loading} onClick={queues.refresh}>Refresh</button></div>
    {queues.loading ? <p>Loading requests…</p> : queues.error ? <p role="alert">{queues.error}</p> : !visible.length ? <p>No matching requests.</p> : <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr>{['Customer','Product / plan','Requested','Status','Actions'].map(h=><th className="p-3 bg-[#042B1B] text-white" key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(r=>{const c=customer(r); const days=Number(r.plan_days); const count=r.frequency==='alternate'?Math.ceil(days/2):days; const end=new Date(`${r.start_date}T00:00:00Z`); end.setUTCDate(end.getUTCDate()+days-1); return <tr className="border-b align-top" key={r.id || `${r.customer_id}:${r.product_id}`}><td className="p-3"><strong>{c.name || 'Customer details unavailable'}</strong><div>{c.phone || '—'}</div><div>{c.email || '—'}</div>{!isProduct && <div>{c.address || '—'}</div>}</td><td className="p-3"><strong>{name(r)}</strong>{!isProduct && <><div>{r.quantity} {product(r).unit || ''} per delivery · {r.frequency}</div><div>{days} days · {r.delivery_slot}</div><div>{r.start_date} to {Number.isFinite(end.getTime()) ? end.toISOString().slice(0,10) : '—'} (planned)</div><div>₹{Number(r.price_per_day).toFixed(2)} / delivery</div><div>Estimated total ₹{(count*Number(r.price_per_day)).toFixed(2)}</div></>}</td><td className="p-3">{new Date(r.requested_at || r.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td className="p-3 capitalize">{status(r,tab)}</td><td className="p-3">{pending(r,tab) && <div className="flex gap-2"><button disabled={busy} className="bg-[#042B1B] text-white rounded-lg px-3 py-2 disabled:opacity-50" onClick={()=>decide(r,true)}>Approve</button><button disabled={busy} className="border border-red-300 text-red-700 rounded-lg px-3 py-2 disabled:opacity-50" onClick={()=>decide(r,false)}>Reject</button></div>}{isProduct && r.status === 'rejected' && <button disabled={busy} className="border rounded-lg px-3 py-2 disabled:opacity-50" onClick={()=>decide(r,true)}>Approve</button>}{isProduct && r.status === 'approved' && <button disabled={busy} className="border border-red-300 text-red-700 rounded-lg px-3 py-2 disabled:opacity-50" onClick={()=>decide(r,false)}>Withdraw</button>}</td></tr>})}</tbody></table></div>}
  </section>;
}

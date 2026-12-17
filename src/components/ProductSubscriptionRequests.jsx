import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export function ProductSubscriptionRequests({ user, productId, admin = false, onSubscribe, canSubscribe = false }) {
  const [state, setState] = useState({ key: '', rows: [], error: '', loading: true });
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const key = `${user?.id || ''}:${productId || ''}:${admin}`;
  const current = state.key === key ? state : { rows: [], error: '', loading: true };
  async function requireSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session || data.session.user.id !== user?.id) throw new Error('SESSION_REQUIRED');
  }
  useEffect(() => {
    let cancelled = false;
    setState({ key, rows: [], error: '', loading: true });
    if (!user?.id) return;
    async function load() {
      try {
        await requireSession();
        let query = supabase.from('product_subscription_requests').select('*');
        if (!admin) query = query.eq('customer_id', user.id).eq('product_id', productId);
        const { data, error } = await query;
        if (error) throw error;
        if (!cancelled) setState({ key, rows: data || [], error: '', loading: false });
      } catch (error) {
        console.error('Subscription request lookup failed', error);
        if (!cancelled) setState({ key, rows: [], error: error.message === 'SESSION_REQUIRED' ? 'Please sign in again.' : 'Unable to load approval status. Please retry.', loading: false });
      }
    }
    load();
    return () => { cancelled = true; };
  }, [key, revision]);
  async function act(row, status) {
    if (busy || current.loading || current.error) return;
    setBusy(true);
    try {
      await requireSession();
      const result = admin
        ? await supabase.from('product_subscription_requests').update({ status }).eq('customer_id', row.customer_id).eq('product_id', row.product_id).select().single()
        : await supabase.rpc('smf_request_product_subscription', { p_product_id: productId });
      if (result.error) throw result.error;
      setState({ key, rows: [], error: '', loading: true });
      setRevision(v => v + 1);
    } catch (error) {
      console.error('Subscription request action failed', error);
      setState(s => s.key === key ? { ...s, error: 'Unable to save request. Please retry.' } : s);
    } finally { setBusy(false); }
  }
  const buttonClass = 'w-full min-w-0 min-h-[36px] px-1.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F3E2E] text-[11px] leading-tight font-bold flex items-center justify-center text-center disabled:opacity-50 disabled:cursor-not-allowed';
  if (!user?.id) return admin ? null : <Link className={buttonClass} to="/login">Request Subscription</Link>;
  if (current.loading) return <button className={buttonClass} disabled>Checking approval…</button>;
  if (current.error) return <div className="min-w-0 space-y-1"><p role="alert" className="text-xs text-stone-600 break-words">{current.error}</p><button className={buttonClass} onClick={() => setRevision(v => v + 1)}>Retry</button></div>;
  if (admin) return <section className="p-3 space-y-2 text-sm"><strong>Product subscription requests</strong>{current.rows.length === 0 && <p>No requests.</p>}{current.rows.map(r => <div key={r.customer_id + r.product_id} className="border p-2 rounded break-words"><p>{r.customer_id} · {({p2:'Ghee',p3:'Paneer',p5:'Butter'})[r.product_id]} · {r.status}</p><button disabled={busy} onClick={() => act(r,'approved')}>Approve</button> <button disabled={busy} onClick={() => act(r,'rejected')}>Reject</button></div>)}</section>;
  const status = current.rows[0]?.status;
  if (status === 'pending') return <button className={buttonClass} disabled>Approval Pending</button>;
  if (status === 'rejected') return <button type="button" className={buttonClass} disabled={busy} onClick={() => act()} title="Your last request was not approved. You can ask again.">Not Approved · Ask Again</button>;
  if (status === 'approved') return <button type="button" className={buttonClass} disabled={!canSubscribe || busy} onClick={onSubscribe}>Subscribe Now</button>;
  return <button type="button" className={buttonClass} disabled={busy} onClick={() => act()}>Request Subscription</button>;
}

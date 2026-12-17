import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useApp } from '../context/AppContext';
import { fetchOrderPacks, packsText } from '../lib/orderPacks.mjs';
const field = 'w-full border rounded-xl p-3 bg-white';
export function CustomerProfile() {
  const {user,setUser} = useApp();
  const [name,setName]=useState(user.name || '');
  const [address,setAddress]=useState(user.address || '');
  const [busy,setBusy]=useState(false), [message,setMessage]=useState('');
  async function save(e) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const {data,error}=await supabase.from('profiles').update({name:name.trim(),address:address.trim()}).eq('id',user.id).select('name,address').single();
      if(error) throw error;
      setUser(previous=>previous?.id===user.id?{...previous,...data}:previous);
      setMessage('Profile saved. Address applies to future orders only.');
    } catch(e) {setMessage(e.message || 'Unable to save profile');} finally {setBusy(false);}
  }
  return <form onSubmit={save} className="max-w-xl bg-white border rounded-3xl p-6 space-y-4">
    <h2 className="text-xl font-bold">My Profile</h2>
    <label className="block">Full name<input className={field} required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="block">Email<input className={field} readOnly value={user.email || ''}/></label>
    <label className="block">Mobile number<input className={field} readOnly value={user.phone || ''}/></label>
    <p className="text-sm text-stone-500">Please contact the administrator to update your mobile number.</p>
    <label className="block">Delivery address<textarea className={field} required maxLength={1000} value={address} onChange={e=>setAddress(e.target.value)}/></label>
    <p className="text-sm">Existing orders and subscriptions are not changed.</p>
    <button disabled={busy || !name.trim() || !address.trim()} className="bg-[#0F3E2E] text-white rounded-xl px-5 py-3 disabled:opacity-50">{busy?'Saving…':'Save Changes'}</button><p role="status">{message}</p>
  </form>;
}
export function CustomerOrders() {
  const {user,products=[]}=useApp();
  const [rows,setRows]=useState([]),[page,setPage]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  useEffect(()=>{let active=true;setBusy(true);setError('');setRows([]);
    (async()=>{try {const {data,error}=await supabase.from('one_time_orders').select('id,order_number,order_date,created_at,items,total_amount,payment_status,status,delivery_slot').eq('customer_id',user.id).order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*20,page*20+20);if(error)throw error;const packs=await fetchOrderPacks(supabase,(data||[]).map(o=>o.id));if(active)setRows((data||[]).map(o=>({...o,packs:packs[o.id]})));}catch(e){if(active)setError(e.message||'Unable to load orders');}finally{if(active)setBusy(false);}})();return()=>{active=false;};},[user.id,page,refresh]);
  const money=v=>v!=null&&Number.isFinite(Number(v))?`₹${Number(v).toFixed(2)}`:'—';
  return <section className="space-y-4"><div className="flex justify-between"><h2 className="text-xl font-bold">My Orders</h2><button className="underline" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>
    {busy?<p>Loading orders…</p>:error?<p role="alert">{error}</p>:rows.length===0?<p>No registered orders found.</p>:rows.slice(0,20).map(o=><article key={o.id} className="bg-white border rounded-2xl p-5 space-y-2"><div className="flex flex-wrap justify-between gap-2"><strong>{o.order_number||o.id}</strong><span>{o.order_date||o.created_at?.slice(0,10)}</span></div>
    {(Array.isArray(o.items)?o.items:[]).map((item,i)=><div key={i} className="flex justify-between gap-2"><span>{item.name||item.product_name||item.productName||products.find(p=>String(p.id)===String(item.product_id??item.productId??item.id))?.name||'Product name unavailable'} × {item.quantity}{packsText(o.packs,item.product_id)&&<small className="block text-stone-500">Packs: {packsText(o.packs,item.product_id)}</small>}</span><span>{money(item.price)} / unit</span></div>)}
    <p>Total: <strong>{money(o.total_amount)}</strong></p><p>Payment: {o.payment_status||'—'} · Delivery: {o.status||'—'}</p><p>{o.delivery_slot}</p></article>)}
    <div className="flex gap-4"><button disabled={busy||page===0} onClick={()=>setPage(p=>p-1)} className="border rounded px-3 py-2 disabled:opacity-40">Previous</button><span>Page {page+1}</span><button disabled={busy||rows.length<=20} onClick={()=>setPage(p=>p+1)} className="border rounded px-3 py-2 disabled:opacity-40">Next</button></div></section>;
}

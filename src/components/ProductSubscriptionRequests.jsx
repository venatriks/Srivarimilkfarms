import React, {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
export function ProductSubscriptionRequests({user,productId,admin=false,onSubscribe}) {
  const [rows,setRows]=useState([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function load(){
    let query=supabase.from('product_subscription_requests').select('*');
    if(!admin) query=query.eq('customer_id',user.id).eq('product_id',productId);
    const {data,error}=await query;
    if(error) throw error;
    setRows(data||[]);
  }
  useEffect(()=>{setRows([]);setError('');if(user?.id) load().catch(e=>setError(e.message));},[user?.id,productId,admin]);
  async function act(row,status){
    setBusy(true);setError('');
    try {
      const result=admin?await supabase.from('product_subscription_requests').update({status}).eq('customer_id',row.customer_id).eq('product_id',row.product_id).select().single():await supabase.from('product_subscription_requests').insert({customer_id:user.id,product_id:productId});
      if(result.error) throw result.error;
      await load();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  if(!user?.id)return null;
  return <section className="p-3 space-y-2 text-sm"><strong>{admin?'Product subscription requests':'Subscription approval'}</strong>{error&&<p role="alert">{error}</p>}{admin?rows.map(r=><div key={r.customer_id+r.product_id} className="border p-2 rounded"><p>{r.customer_id} · {({p2:'Ghee',p3:'Paneer',p5:'Butter'})[r.product_id]} · {r.status}</p><button disabled={busy} onClick={()=>act(r,'approved')}>Approve</button> <button disabled={busy} onClick={()=>act(r,'rejected')}>Reject</button></div>):rows.length?<><p>Status: {rows[0].status}</p>{rows[0].status==='approved'&&<button onClick={onSubscribe}>Subscribe</button>}</>:<button disabled={busy} onClick={()=>act()}>Request subscription approval</button>}</section>;
}

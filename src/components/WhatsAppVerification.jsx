import React,{useState,useEffect} from 'react';
import {supabase} from '../lib/supabase';
import {WHATSAPP_API_BASE_URL} from '../lib/apiConfig';
// hideWhenVerified: show nothing once the number is verified, or while the first check is still running.
export default function WhatsAppVerification({hideWhenVerified=false}){
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[url,setUrl]=useState(''),[verified,setVerified]=useState(null);
 useEffect(()=>{ request('GET'); },[]);
 // Customer comes back from WhatsApp: check again without a click.
 useEffect(()=>{
  if(!hideWhenVerified||!url||verified===true)return undefined;
  const recheck=()=>{if(document.visibilityState==='visible')request('GET');};
  document.addEventListener('visibilitychange',recheck);
  return()=>document.removeEventListener('visibilitychange',recheck);
 },[hideWhenVerified,url,verified]);
 async function request(method){
  setBusy(true);setMessage('');if(method==='POST')setUrl('');
  try{
   const {data}=await supabase.auth.getSession();
   if(!data?.session)throw new Error('Please sign in');
   const response=await fetch(`${WHATSAPP_API_BASE_URL.replace(/\/$/,'')}/whatsapp/verification`,{method,headers:{Authorization:`Bearer ${data.session.access_token}`,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({consent})}:{})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||'Request failed');
   if(method==='POST'){setUrl(result.url);setMessage('Open WhatsApp and send the prefilled message within 10 minutes.');}else{setVerified(result.verified===true);setMessage(result.verified?'WhatsApp verified — eligible updates will be sent automatically':'Not verified yet — send the verification message, then check status');}
  }catch(e){setVerified(v=>v===null?false:v);setMessage(e.message);}finally{setBusy(false);}
 }
 if(hideWhenVerified&&verified!==false)return null;
 return <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3 mb-6 shadow-sm"><h2 className="text-base sm:text-lg font-bold text-[#042B1B]">WhatsApp notifications</h2><label className="flex items-start gap-2 text-sm text-stone-700"><input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-[#042B1B]" checked={consent} onChange={e=>{setConsent(e.target.checked);setUrl('');}}/>I agree to receive order, payment and subscription updates on WhatsApp.</label><div className="flex gap-2 flex-wrap items-center"><button type="button" disabled={!consent||busy} onClick={()=>request('POST')} className="rounded-xl bg-[#042B1B] text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Verify WhatsApp</button><button type="button" disabled={busy} onClick={()=>request('GET')} className="rounded-xl border border-[#042B1B] text-[#042B1B] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Check status</button>{url&&<a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline text-green-700">Open WhatsApp</a>}</div><p role="status" className="text-xs text-stone-600">{message}</p></section>;
}

import React,{useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './promotions.css';
export const promotionImage = p => p.image_path==='builtin:christmas' ? `${import.meta.env.BASE_URL}images/christmas-colostrum.webp` : supabase.storage.from('smf-promotions').getPublicUrl(p.image_path).data.publicUrl;
export function PromotionDialog({offer,onClose,preview=false}) {
 const ref=useRef(null);
 useEffect(()=>{const d=ref.current; if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open',''); return ()=>{if(d.open&&typeof d.close==='function')d.close();};},[]);
 return <dialog ref={ref} className={`smf-promo ${offer.animation}`} onCancel={e=>{e.preventDefault();onClose();}}>
 <div className="smf-poster"><img src={promotionImage(offer)} alt={offer.title} loading="eager" decoding="async" onError={e=>{e.currentTarget.alt=`${offer.title} — image unavailable`;}}/><div className="smf-shine"/><div className="smf-burst"/>
 <div className="smf-particles" aria-hidden="true">{Array.from({length:45},(_,i)=><i key={i} style={{left:`${i*37%100}%`,width:2+i%4,height:2+i%4,animationDuration:`${4+i%6}s`,animationDelay:`-${i*.27}s`}}/>)}</div>
 <button type="button" className="smf-close" onClick={onClose} aria-label="Close advertisement">×</button></div>
 <div className="smf-brand">SRIVARI MILK FARMS</div>
 {offer.whatsapp && <div className="smf-actions">{preview?<span>WhatsApp ordering (preview)</span>:<a href={`https://wa.me/${offer.whatsapp}?text=${encodeURIComponent(offer.message||offer.title)}`} target="_blank" rel="noopener noreferrer">Order Today on WhatsApp</a>}</div>}
 </dialog>;
}
export default function PromotionPopup(){
 const [offer,setOffer]=useState(null);
 useEffect(()=>{let alive=true,busy=false,timer=null,latest=null;const shown=new Set();
 const check=async()=>{if(busy)return;busy=true;try{const {data,error}=await supabase.rpc('smf_active_promotion');if(!alive)return;latest=error?null:data?.[0]||null;setOffer(old=>old&&latest?.id===old.id?latest:null);if(!latest||shown.has(latest.id)||timer)return;timer=setTimeout(()=>{timer=null;if(!alive||!latest||Date.parse(latest.ends_at)<=Date.now()||shown.has(latest.id))return;shown.add(latest.id);setOffer(latest);},2000);}catch{latest=null;if(alive)setOffer(null);}finally{busy=false;}};
 check();const interval=setInterval(check,15000);return()=>{alive=false;clearInterval(interval);clearTimeout(timer);};},[]);
 useEffect(()=>{if(!offer)return;const t=setTimeout(()=>setOffer(null),Math.max(0,Math.min(2147483647,Date.parse(offer.ends_at)-Date.now())));return()=>clearTimeout(t);},[offer]);
 return offer?<PromotionDialog key={offer.id} offer={offer} onClose={()=>setOffer(null)}/>:null;
}

import React,{useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './promotions.css';
export const promotionImage = p => p.image_path==='builtin:christmas' ? `${import.meta.env.BASE_URL}images/christmas-colostrum.webp` : supabase.storage.from('smf-promotions').getPublicUrl(p.image_path).data.publicUrl;
export function PromotionDialog({offer,onClose,preview=false}) {
 const ref=useRef(null);
 useEffect(()=>{const d=ref.current; d.showModal(); return ()=>{if(d.open)d.close();};},[]);
 return <dialog ref={ref} className={`smf-promo ${offer.animation}`} onCancel={e=>{e.preventDefault();onClose();}}>
 <div className="smf-poster"><img src={promotionImage(offer)} alt={offer.title}/><div className="smf-shine"/><div className="smf-burst"/>
 <div className="smf-particles" aria-hidden="true">{Array.from({length:45},(_,i)=><i key={i} style={{left:`${i*37%100}%`,width:2+i%4,height:2+i%4,animationDuration:`${4+i%6}s`,animationDelay:`-${i*.27}s`}}/>)}</div>
 <button type="button" className="smf-close" onClick={onClose} aria-label="Close advertisement">×</button></div>
 <div className="smf-brand">SRIVARI MILK FARMS</div>
 {offer.whatsapp && <div className="smf-actions">{preview?<span>WhatsApp ordering (preview)</span>:<a href={`https://wa.me/${offer.whatsapp}?text=${encodeURIComponent(offer.message||offer.title)}`} target="_blank" rel="noopener noreferrer">Order Today on WhatsApp</a>}</div>}
 </dialog>;
}
export default function PromotionPopup(){
 const [offer,setOffer]=useState(null);
 useEffect(()=>{let alive=true,busy=false,timer; const check=async()=>{if(busy)return;busy=true;try{const {data,error}=await supabase.rpc('smf_active_promotion');if(!alive)return;if(error){setOffer(null);return;}const p=data?.[0];setOffer(old=>old?.id===p?.id?p||null:null);if(!p)return;let seen=false;try{seen=sessionStorage.getItem(`smf-promo:${p.id}`)==='1';}catch{}if(!seen&&!timer){timer=setTimeout(()=>{timer=null;if(!alive||Date.parse(p.ends_at)<=Date.now())return;try{sessionStorage.setItem(`smf-promo:${p.id}`,'1');}catch{}setOffer(p);},2000);}}catch{if(alive)setOffer(null);}finally{busy=false;}};check();const interval=setInterval(check,15000);return()=>{alive=false;clearInterval(interval);clearTimeout(timer);};},[]);
 useEffect(()=>{if(!offer)return;const t=setTimeout(()=>setOffer(null),Math.max(0,Math.min(2147483647,Date.parse(offer.ends_at)-Date.now())));return()=>clearTimeout(t);},[offer]);
 return offer?<PromotionDialog key={offer.id} offer={offer} onClose={()=>setOffer(null)}/>:null;
}

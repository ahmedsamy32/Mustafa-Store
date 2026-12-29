"use client";
import {useRef,useState} from "react";
import {ShoppingBag} from "lucide-react";
import {defaultSlides,type HeroSlide} from "@/lib/hero";

export function HeroBanner({slides}:{slides?:HeroSlide[]}){
 const items=slides?.length?slides:defaultSlides;
 const [position,move]=useState(0);
 const [failed,markFailed]=useState("");
 const touch=useRef(0);
 const index=position<items.length?position:0;
 const current=items[index];
 const fallback=defaultSlides[0].image;
 const src=current.image&&current.image!==failed?current.image:fallback;
 const original=defaultSlides.findIndex(item=>item.image===src);
 function previousOrNext(shift:number){
  if(Math.abs(shift)>65)move((index+(shift>0?1:-1)+items.length)%items.length);
 }
 function onError(){
  if(src!==fallback)markFailed(src);
 }
 return <section className={"hero "+(original<0?"hero-custom":"slide-"+original)} aria-label="تشكيلات المتجر"
  onTouchStart={e=>{touch.current=e.touches[0].clientX}}
  onTouchEnd={e=>previousOrNext(e.changedTouches[0].clientX-touch.current)}>
  <img className="hero-image" key={src} src={src} alt="" fetchPriority="high" referrerPolicy="no-referrer"
   onError={onError} ref={node=>{if(node?.complete&&!node.naturalWidth)onError()}}/>
  <div className="hero-copy" key={index} aria-live="polite">
   <h1 dir="auto" className={current.title.length>35?"long-title":undefined}>{current.title}</h1>
   {current.subtitle&&<p dir="auto">{current.subtitle}</p>}
   {current.cta&&current.href&&<a className="primary cta" href={current.href}><bdi>{current.cta}</bdi><ShoppingBag size={20}/></a>}
  </div>
  {items.length>1&&<div className="dots">{items.map((item,i)=>
   <button type="button" aria-label={item.title} className={i===index?"current":""} key={i}
    onClick={()=>move(i)} aria-current={i===index}><span/></button>)}</div>}
 </section>;
}

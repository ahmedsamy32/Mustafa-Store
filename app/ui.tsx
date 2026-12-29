"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {ChevronDown,ImageOff,Minus,Plus,X} from "lucide-react";
import {storeIcon,money,type Line,type Product} from "@/lib/catalog";

export function OrderProduct({item,visible=true,quantity=false}:{item:Line;visible?:boolean;quantity?:boolean}){
 const [failed,setFailed]=useState(false);
 const src=item.photo;
 const valid=src&&/^\/(?:images\/[\w-]+\.webp|api\/image\/[\da-f-]{36})$/.test(src);
 return <span className="order-product">
  {visible&&valid&&!failed?
   <a className="order-thumb" href={src} target="_blank" rel="noopener noreferrer" aria-label={"عرض صورة "+item.name}>
    <img src={src} width={48} height={48} alt="" onError={()=>setFailed(true)}/>
   </a>:
   <span className="order-thumb" aria-hidden="true"><ImageOff size={17}/></span>}
  <span><bdi>{item.name}</bdi>{quantity&&<> × <bdi dir="ltr">{item.count}</bdi></>}</span>
 </span>;
}

export function Brand({name,logo}:{name:string;logo?:string}){
 const [missing,setMissing]=useState("");
 return <span className="brand" dir="ltr"><span dir="auto" className={/[\u0600-\u06ff]/.test(name)?"ar":name.length>8?"long":""}>{name}</span>
 {logo&&missing!==logo?<img className="store-logo" src={storeIcon(logo)} alt="" onError={()=>setMissing(logo)}/>:<svg viewBox="0 0 58 56" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
 <path d="M29 48C16 36 18 20 29 6c11 14 13 30 0 42Z"/>
 <path d="M29 48C14 45 7 31 9 15c14 4 20 16 20 33Zm0 0c15-3 22-17 20-33-14 4-20 16-20 33Z"/>
 <path d="M29 48C14 51 6 43 2 30c13-1 22 7 27 18Zm0 0c15 3 23-5 27-18-13-1-22 7-27 18Z"/>
 </svg>}</span>
}
export function Modal({title,close,children,size=""}:{title:string;close:()=>void;children:ReactNode;size?:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current!,previous=document.body.style.overflow;dialog.showModal();document.body.style.overflow="hidden";return ()=>{dialog.close();document.body.style.overflow=previous}},[]);
 return <dialog ref={ref} className={"modal "+size} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
 <div className="modal-inner"><div className="modal-head"><h2>{title}</h2><button aria-label="إغلاق" className="icon" onClick={close}><X/></button></div>
 {children}</div></dialog>
}
export function Quantity({value,change}:{value:number;change:(x:number)=>void}){
 return <div className="counter"><button type="button" aria-label="زيادة الكمية" disabled={value>=20} onClick={()=>change(value+1)}><Plus size={16}/></button><span>{value}</span><button type="button" aria-label="تقليل الكمية" disabled={value<=1} onClick={()=>change(value-1)}><Minus size={16}/></button></div>
}
export function Price({p}:{p:Product}){return <div className="price"><b>{money(p.price)}</b>{p.old>p.price&&<s>{money(p.old)}</s>}</div>}
export function Select({children,...rest}:React.ComponentProps<"select">){
 return <span className="select"><select {...rest}>{children}</select><ChevronDown size={16}/></span>
}
export function Summary({subtotal,shipping,fee=0,estimate=false}:{subtotal:number;shipping:number;fee?:number;estimate?:boolean}){
 return <div className="summary">
 <div>قيمة المنتجات <span>{money(subtotal)}</span></div>
 <div>{estimate?"الشحن الأساسي":"الشحن"} <span>{shipping?money(shipping):"مجاني"}</span></div>
 {!!fee&&<div>رسوم الدفع عند الاستلام <span>{money(fee)}</span></div>}
 <div>{estimate?"الإجمالي التقديري":"الإجمالي"} <b>{money(subtotal+shipping+fee)}</b></div>
 </div>
}

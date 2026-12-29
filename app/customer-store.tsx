"use client";
import {useEffect,useRef,useState} from "react";
import {Clock3,Heart} from "lucide-react";
import {methods,money,numberOf,payments,request,states,type Order} from "@/lib/catalog";

export function clearLegacyCustomerData(){
 // These keys belonged to older storefront versions. Never read or import them into an account.
 try{
  for(const key of ["luna-saved","luna-last","cleared","luna-orders","luna-wishlist","luna-order-history",
   "mustafa-saved","mustafa-last","mustafa-orders","mustafa-wishlist","mustafa-order-history"]){
   localStorage.removeItem(key);
  }
 }catch{}
}

export function useWishlist(phone:string|undefined,expire:()=>void){
 const [list,setList]=useState<{owner:string;ids:string[]}|null>(null);
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const [attempt,retry]=useState(0);
 const version=useRef(0);
 useEffect(()=>{
  const current=++version.current;
  setList(null);wait(false);fail("");
  if(!phone)return;
  request("wishlist").then(result=>{
   if(current!==version.current)return;
   if(result.accountPhone!==phone)return expire();
   setList({owner:phone,ids:result.ids});
  }).catch(err=>{
   if(current!==version.current)return;
   if(err.status===401)expire();
   else fail("تعذّر تحميل المفضلة.");
  });
  return ()=>{version.current++};
 },[phone,attempt,expire]);
 const active=list?.owner===phone?list:null;
 async function toggle(productId:string){
  if(!active||busy)return;
  const current=version.current;
  const saved=!active.ids.includes(productId);
  wait(true);fail("");
  try{
   const result=await request("wishlist",{productId,saved,accountPhone:phone});
   if(current!==version.current)return;
   if(result.saved!==saved||result.productId!==productId)throw new Error();
   setList({owner:active.owner,ids:saved?[productId,...active.ids]:active.ids.filter(id=>id!==productId)});
  }catch(err){
   if(current!==version.current)return;
   const status=(err as {status?:number}).status;
   if(status===401||status===409)expire();
   else fail("تعذّر تحديث المفضلة. حاولي مرة أخرى.");
  }finally{if(current===version.current)wait(false)}
 }
 return {ids:active?.ids??[],busy,loading:!!phone&&!active&&!error,error,toggle,reload:()=>retry(n=>n+1)};
}

export function WishlistLogin(){
 return <div className="wishlist-login">
  <Heart size={32}/><p>سجّل الدخول لحفظ منتجاتك المفضلة والوصول إليها في أي وقت</p>
  <a className="primary" href="/account">تسجيل الدخول</a>
 </div>;
}

export function useLatestOrder(phone:string|undefined,receipt:string|undefined,expire:()=>void){
 const [latest,setLatest]=useState<{owner:string;id:string}|null>(null);
 useEffect(()=>{
  setLatest(null);
  if(!phone||receipt)return;
  let active=true;
  request("orders").then(data=>{
   if(!active)return;
   if(data.accountPhone!==phone)return expire();
   if(data.latest)setLatest({owner:phone,id:data.latest});
  }).catch(err=>{if(active&&err.status===401)expire()});
  return ()=>{active=false};
 },[phone,receipt,expire]);
 return phone?(receipt||(latest?.owner===phone?latest.id:null)):null;
}

type Summary=Pick<Order,"id"|"order_number"|"status"|"method"|"payment"|"total">;
type PaidLine={id:string;count:number};
export function OrderTracking({id,expire,paid}:{id:string;expire:()=>void;paid:(items:PaidLine[])=>void}){
 const [order,track]=useState<Summary|null>(null),[failed,fail]=useState(false);
 useEffect(()=>{
  let active=true,timer:number;
  async function read(){
   try{
    const result=await request("orders?id="+encodeURIComponent(id));
    if(!active)return;
    if(result.id!==id)throw new Error();
    track(result);
    if(result.method==="card"&&result.payment==="pending")timer=window.setTimeout(read,5000);
    if(result.method==="card"&&result.payment==="paid"&&result.paidCart)paid(result.paidCart);
   }catch(err){
    if(!active)return;
    track(null);
    if((err as {status?:number}).status===401)expire();
    else fail(true);
   }
  }
  read();
  return ()=>{active=false;clearTimeout(timer)};
 },[id,expire,paid]);
 return <div className="pad receipt">
  <Clock3 className="stamp"/>
  {order?<><h2>طلب رقم <bdi>{numberOf(order.id,order.order_number)}</bdi></h2>
   <div className="pair">حالة الطلب<b>{states[order.status]}</b></div>
   <div className="pair">{methods[order.method]}<b>{payments[order.payment]}</b></div>
   <div className="pair">الإجمالي<b>{money(order.total)}</b></div>
   {order.method==="card"&&order.payment==="pending"&&<p>في انتظار تأكيد Paymob. لا تعيدي الدفع أثناء المراجعة.</p>}
  </>:<p role="status">{failed?"تعذر الوصول للطلب.":"جارٍ استرجاع حالة الطلب…"}</p>}
 </div>;
}

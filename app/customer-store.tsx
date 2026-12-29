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

export function consumeReceipt(){
 const url=new URL(location.href);
 const id=url.searchParams.get("receipt");
 if(id===null)return null;
 url.searchParams.delete("receipt");
 history.replaceState(history.state,"",url.pathname+url.search+url.hash);
 return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)?id:null;
}

export function useWishlist(userId:string|undefined,expire:()=>void){
 const [list,setList]=useState<{owner:string;ids:string[]}|null>(null);
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const [attempt,retry]=useState(0);
 const version=useRef(0);
 useEffect(()=>{
  const current=++version.current;
  setList(null);wait(false);fail("");
  if(!userId)return;
  request("wishlist").then(result=>{
   if(current!==version.current)return;
   if(result.accountId!==userId)return expire();
   setList({owner:userId,ids:result.ids});
  }).catch(err=>{
   if(current!==version.current)return;
   if(err.status===401)expire();
   else fail("تعذّر تحميل المفضلة.");
  });
  return ()=>{version.current++};
 },[userId,attempt,expire]);
 const active=list?.owner===userId?list:null;
 async function toggle(productId:string){
  if(!active||busy)return;
  const current=version.current;
  const saved=!active.ids.includes(productId);
  wait(true);fail("");
  try{
   const result=await request("wishlist",{productId,saved,accountId:userId});
   if(current!==version.current)return;
   if(result.saved!==saved||result.productId!==productId)throw new Error();
   setList({owner:active.owner,ids:saved?[productId,...active.ids]:active.ids.filter(id=>id!==productId)});
  }catch(err){
   if(current!==version.current)return;
   const status=(err as {status?:number}).status;
   if(status===401||status===409)expire();
   else fail("تعذّر تحديث المفضلة. يرجى إعادة المحاولة.");
  }finally{if(current===version.current)wait(false)}
 }
 return {ids:active?.ids??[],busy,loading:!!userId&&!active&&!error,error,toggle,reload:()=>retry(n=>n+1)};
}

export function WishlistLogin(){
 return <div className="wishlist-login">
  <Heart size={32}/><p>يرجى تسجيل الدخول لحفظ المنتجات المفضلة والوصول إليها في أي وقت</p>
  <a className="primary" href="/account">تسجيل الدخول</a>
 </div>;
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
   {order.method==="card"&&order.payment==="pending"&&<p>في انتظار تأكيد Paymob. يرجى عدم تكرار الدفع أثناء المراجعة.</p>}
  </>:<p role="status">{failed?"تعذر الوصول للطلب.":"جارٍ استرجاع حالة الطلب…"}</p>}
 </div>;
}

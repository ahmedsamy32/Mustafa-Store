"use client";
import {useState} from "react";
import {Banknote, CreditCard, Smartphone, Clipboard, Check} from "lucide-react";
import {delivery,activeRegions,digits,methods,mobile,phone,money,request,type CustomerProfile,type Method,type Store,type Line} from "@/lib/catalog";
import {OrderProduct,Select,Summary} from "./ui";
export type Receipt={id:string;order_number?:string;method:Method;total:number};
export function Checkout({store,lines,subtotal,back,done,profile,expire,isCurrent}:{profile:CustomerProfile;expire:()=>void;isCurrent:()=>boolean;store:Store;lines:Line[];subtotal:number;back:()=>void;done:(r:Receipt)=>void}){
 const [method,pay]=useState<Method>("cod");
 const [id]=useState(()=>crypto.randomUUID());
 const [error,fail]=useState(""),[busy,wait]=useState(false),[copied,copy]=useState(false);
 const [region,setRegion]=useState("");
 const s=store.settings;
 const regions=activeRegions(s);
 const {shipping,fee}=delivery(s,method,region,subtotal);
 const total=subtotal+shipping+fee;
 const target=method==="instapay"||method==="cash"?s[method]:"";
 const available=["cod",...(s.instapay?["instapay"]:[]),...(s.cash?["cash"]:[]),...(s.cards&&store.cardReady?["card"]:[])] as Method[];
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault(); if(busy)return;
  const form=new FormData(e.currentTarget);
  const field=(name:string)=>String(form.get(name)||"").trim();
  if(!regions.includes(region))return fail("يرجى اختيار محافظة التوصيل من القائمة.");
  const customer={region,name:field("name"),phone:phone(field("phone")),city:field("city"),address:field("address"),note:field("note"),email:field("email")};
  if(!mobile.test(customer.phone))return fail("يرجى إدخال رقم موبايل مصري صحيح من 11 رقمًا.");
  wait(true);fail("");
  try{
   const r=await request("orders",{id,customer,accountId:profile.id,revision:store.revision,method,reference:digits(field("reference")),items:lines.map(({id,count,price})=>({id,count,price})),total});
   if(!isCurrent())return;
   if(r.id!==id || (method==="card"&&!r.url))throw new Error("لم يتم تأكيد تسجيل الطلب.");
   if(r.url){window.location.assign(r.url);return}
   done({id:r.id,order_number:r.order_number,total,method});
  }catch(err){
   if(!isCurrent())return;
   if((err as {status?:number}).status===401){
    expire();
    window.location.assign("/account?checkout=1");
    return;
   }
   fail((err as Error).message);
  }finally{wait(false)}
 }
 if(s.ordersOpen===false||!regions.length)return <p className="pad" role="status">استقبال الطلبات متوقف مؤقتًا.</p>;
 return <form onSubmit={submit} className="checkout pad">
 <fieldset disabled={busy}><legend>بيانات التوصيل</legend>
 <label>الاسم بالكامل<input name="name" defaultValue={profile.name} required minLength={2} maxLength={90} autoComplete="name"/></label>
 <label>المحافظة<Select name="region" autoComplete="address-level1" value={region} onChange={e=>{setRegion(e.target.value);fail("");copy(false)}} required>
  <option value="">اختيار المحافظة</option>
  {regions.map(g=><option key={g} value={g}>{g}</option>)}
 </Select></label>
 <div className="split"><label>رقم الموبايل<input required type="tel" name="phone" defaultValue={profile.phone} autoComplete="tel" dir="ltr" placeholder="01XXXXXXXXX" maxLength={18}/></label>
 <label>المدينة أو المركز<input required minLength={2} maxLength={60} name="city" autoComplete="address-level2" placeholder="مدينة نصر"/></label></div>
 <label>العنوان بالتفصيل<input name="address" required autoComplete="street-address" minLength={6} maxLength={300} placeholder="الشارع ورقم العمارة والدور والشقة"/></label>
 <label>ملاحظات الطلب (اختياري)<input name="note" maxLength={300} placeholder="المقاس أو موديل الموبايل أو أي تفاصيل إضافية"/></label>
 </fieldset>
 <fieldset disabled={busy}><legend>طريقة الدفع</legend>
 {available.map(m=><label key={m} className={"method "+(method===m?"chosen":"")}><input type="radio" name="method" value={m} checked={m===method} onChange={()=>{pay(m);fail("");copy(false)}}/>{m==="cod"?<Banknote/>:m==="card"?<CreditCard/>:<Smartphone/>}{methods[m]}</label>)}
 {target&&region&&<div className="transfer"><p>يرجى تحويل {money(total)} إلى حساب {methods[method]} الموضّح أدناه، ثم إدخال رقم العملية للمراجعة.</p>
 <button type="button" className="copy" onClick={async()=>{try{await navigator.clipboard.writeText(target);copy(true)}catch{fail("تعذّر النسخ التلقائي. يمكن تحديد بيانات الحساب ونسخها يدويًا.")}}}><b dir="ltr">{target}</b>{copied?<Check size={18}/>:<Clipboard size={18}/>}</button>
 <label>رقم عملية التحويل<input name="reference" key={method} dir="ltr" minLength={4} maxLength={75} required/></label><small>يُرجى عدم إدخال أي رقم سري أو رمز تأكيد.</small></div>}
 {method==="card"&&<label>البريد الإلكتروني للدفع<input type="email" name="email" dir="ltr" maxLength={150} required autoComplete="email"/></label>}
 </fieldset>
 <details><summary>مراجعة المنتجات ({lines.length})</summary>{lines.map(p=><div className="pair" key={p.id}><OrderProduct item={p} quantity/><b>{money(p.price*p.count)}</b></div>)}</details>
 <Summary subtotal={subtotal} shipping={shipping} fee={fee} estimate={!region}/>
 <p className="muted">نستخدم هذه البيانات لتجهيز الطلب والتواصل بشأن التوصيل.</p>
 {error&&<p className="error" role="alert">{error}</p>}
 <button className="primary wide" disabled={busy}>{busy?"جارٍ التسجيل…":method==="card"?"الانتقال إلى Paymob":"تأكيد الطلب"}</button>
 <button type="button" className="text-button wide" disabled={busy} onClick={back}>الرجوع للسلة</button>
 </form>
}

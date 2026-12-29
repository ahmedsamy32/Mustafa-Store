"use client";
import {useState} from "react";
import {Banknote, CreditCard, Smartphone, Clipboard, Check} from "lucide-react";
import {delivery,governorates,hasRegions,digits,methods,mobile,phone,money,request,type CustomerProfile,type Method,type Store,type Line} from "@/lib/catalog";
import {OrderProduct,Select,Summary} from "./ui";
export type Receipt={id:string;order_number?:string;method:Method;total:number};
export function Checkout({store,lines,subtotal,back,done,profile,expire,isCurrent}:{profile:CustomerProfile;expire:()=>void;isCurrent:()=>boolean;store:Store;lines:Line[];subtotal:number;back:()=>void;done:(r:Receipt)=>void}){
 const [method,pay]=useState<Method>("cod");
 const [id]=useState(()=>crypto.randomUUID());
 const [error,fail]=useState(""),[busy,wait]=useState(false),[copied,copy]=useState(false);
 const [region,setRegion]=useState("");
 const s=store.settings,regional=hasRegions(s);
 const regions=governorates.filter(g=>!s.disabledRegions?.includes(g));
 const {shipping,fee}=delivery(s,method,region,subtotal);
 const total=subtotal+shipping+fee;
 const target=method==="instapay"||method==="cash"?s[method]:"";
 const available=["cod",...(s.instapay?["instapay"]:[]),...(s.cash?["cash"]:[]),...(s.cards&&store.cardReady?["card"]:[])] as Method[];
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault(); if(busy)return;
  const form=new FormData(e.currentTarget);
  const field=(name:string)=>String(form.get(name)||"").trim();
  const customer={region:region||undefined,name:field("name"),phone:phone(field("phone")),city:field("city"),address:field("address"),note:field("note"),email:field("email")};
  if(!mobile.test(customer.phone))return fail("أدخلي رقم موبايل مصري صحيح مكوّن من ١١ رقمًا.");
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
 {regional&&<label>المحافظة<Select value={region} onChange={e=>setRegion(e.target.value)} required>
  <option value="">اختاري المحافظة</option>
  {regions.map(g=><option key={g} value={g}>{g}</option>)}
 </Select></label>}
 <div className="split"><label>رقم الموبايل<input required type="tel" name="phone" defaultValue={profile.phone} autoComplete="tel" dir="ltr" placeholder="01XXXXXXXXX" maxLength={18}/></label>
 <label>{regional?"المدينة أو المركز":"المحافظة والمدينة"}<input required minLength={2} maxLength={60} name="city" autoComplete="address-level2" placeholder={regional?"مدينة نصر":"القاهرة، مدينة نصر"}/></label></div>
 <label>العنوان بالتفصيل<input name="address" required autoComplete="street-address" minLength={6} maxLength={300} placeholder="الشارع ورقم العمارة والدور والشقة"/></label>
 <label>ملاحظات الطلب (اختياري)<input name="note" maxLength={300} placeholder="المقاس أو موديل الموبايل أو أي تفاصيل إضافية"/></label>
 </fieldset>
 <fieldset disabled={busy}><legend>طريقة الدفع</legend>
 {available.map(m=><label key={m} className={"method "+(method===m?"chosen":"")}><input type="radio" name="method" value={m} checked={m===method} onChange={()=>{pay(m);fail("");copy(false)}}/>{m==="cod"?<Banknote/>:m==="card"?<CreditCard/>:<Smartphone/>}{methods[m]}</label>)}
 {target&&(!regional||region)&&<div className="transfer"><p>حوّلي {money(total)} إلى حساب {methods[method]} التالي، ثم أدخلي رقم العملية للمراجعة.</p>
 <button type="button" className="copy" onClick={async()=>{try{await navigator.clipboard.writeText(target);copy(true)}catch{fail("حددي الحساب وانسخيه يدويًا.")}}}><b dir="ltr">{target}</b>{copied?<Check size={18}/>:<Clipboard size={18}/>}</button>
 <label>رقم عملية التحويل<input name="reference" key={method} dir="ltr" minLength={4} maxLength={75} required/></label><small>لا تُدخلي رقمًا سريًا أو رمز تأكيد.</small></div>}
 {method==="card"&&<label>البريد الإلكتروني للدفع<input type="email" name="email" dir="ltr" maxLength={150} required autoComplete="email"/></label>}
 </fieldset>
 <details><summary>مراجعة المنتجات ({lines.length})</summary>{lines.map(p=><div className="pair" key={p.id}><OrderProduct item={p} quantity/><b>{money(p.price*p.count)}</b></div>)}</details>
 <Summary subtotal={subtotal} shipping={shipping} fee={fee} estimate={regional&&!region}/>
 <p className="muted">تُستخدم بياناتك لتجهيز الطلب والتواصل معك لتوصيله.</p>
 {error&&<p className="error" role="alert">{error}</p>}
 <button className="primary wide" disabled={busy}>{busy?"جارٍ التسجيل…":method==="card"?"الانتقال إلى Paymob":"تأكيد الطلب"}</button>
 <button type="button" className="text-button wide" disabled={busy} onClick={back}>الرجوع للسلة</button>
 </form>
}

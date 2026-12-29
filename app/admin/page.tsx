"use client";
import {useState,useEffect} from "react";
import {Package,ShoppingBag,Settings2,LayoutGrid,RefreshCw,LockKeyhole,Eye,EyeOff} from "lucide-react";
import {Brand} from "../ui";
import {setIcons} from "../StoreAppearance";
import {storeName,request,numberOf,type Order,type Store} from "@/lib/catalog";
import {Overview} from "./Overview";
import {Orders} from "./Orders";
import type {Inventory} from "@/lib/order-tools";
import "./style.css";
import "./orders.css";

import Products from "./Products";

import Categories from "./Categories";
import StoreSettings from "./StoreSettings";

type LoginMode="supabase"|"gateway"|"unconfigured";
function Login({mode,onLogin}:{mode:LoginMode;onLogin:()=>Promise<void>}){
 const [pending,setPending]=useState(false),[issue,setIssue]=useState(""),[visible,show]=useState(false);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(pending)return;
  const form=new FormData(e.currentTarget);
  setIssue("");setPending(true);
  try{
   await request("admin/session",{email:form.get("email"),password:form.get("password")});
   await onLogin();
  }catch(err){setIssue((err as Error).message)}
  finally{setPending(false)}
 }
 return <main className="owner-access">
  <div className="owner-card">
   <a href="/" aria-label="الصفحة الرئيسية"><Brand name={storeName}/></a>
   <div className="owner-title"><LockKeyhole size={22}/><h1>لوحة إدارة المتجر</h1></div>
   {mode==="supabase"?<>
    <p className="muted">إدارة المنتجات والطلبات تتطلب تسجيل الدخول بحساب المالك.</p>
    <form onSubmit={submit}>
     <label>البريد الإلكتروني<input name="email" type="email" autoComplete="username" dir="ltr" placeholder="name@example.com" maxLength={254} required/></label>
     <label htmlFor="owner-password">كلمة المرور</label>
     <div className="owner-password">
      <input id="owner-password" name="password" type={visible?"text":"password"} autoComplete="current-password" dir="ltr" required maxLength={1024}/>
      <button type="button" className="icon" onClick={()=>show(!visible)} aria-label={visible?"إخفاء كلمة المرور":"إظهار كلمة المرور"}>{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button>
     </div>
     {issue&&<p className="error" role="alert">{issue}</p>}
     <button className="primary wide" disabled={pending}>{pending?"جارٍ تسجيل الدخول…":"تسجيل الدخول"}</button>
    </form>
   </>:mode==="gateway"?<a href="/signin-with-chatgpt?return_to=%2Fadmin" target="_top" className="primary">الدخول بحساب المالك</a>:<p className="muted">لم يكتمل إعداد حساب المالك بعد.</p>}
   <a className="text-button owner-back" href="/">العودة إلى المتجر</a>
  </div>
 </main>;
}

export default function Admin(){
 const [mode,setMode]=useState<LoginMode|null>(null);
 const [store,load]=useState<Store|null>(null),[orders,list]=useState<Order[]>([]),[error,fail]=useState(""),[busy,wait]=useState(false);
 const [tab,choose]=useState(0),[saved,notify]=useState("");
 const [edited,setEdited]=useState(false);
 function discardSettings(){
  return tab!==3||!edited||window.confirm("توجد تغييرات غير محفوظة في إعدادات المتجر. هل يتم تجاهلها؟");
 }
 const [inventory,setInventory]=useState<Inventory>({});
 async function reload(){
  fail("");wait(true);notify("");
  try{
   const r=await request("admin?offset=0");
   // Use a complete snapshot for instant search, totals and export, even past the first 50.
   const snapshot=new Map<string,Order>();
   let batch:Order[]=r.orders,offset=0;
   while(batch.length){
    for(const order of batch)snapshot.set(order.id,order);
    offset+=batch.length;
    if(batch.length<50)break;
    batch=(await request("admin?ordersOnly=1&offset="+offset)).orders;
   }
   load(r.store);setMode(r.loginMode);list(Array.from(snapshot.values()));setInventory(r.inventory);
  }catch(e){
   const err=e as Error & {status?:number;loginMode?:LoginMode};
   if(err.status===403){load(null);list([]);setInventory({});setMode(err.loginMode??"unconfigured")}
   else fail(err.message);
  }finally{wait(false)}
 }
 async function logout(){
  wait(true);fail("");
  try{
   await request("admin/session",{action:"logout"});
   load(null);list([]);choose(0);notify("");setInventory({});
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{reload()},[]);
 useEffect(()=>{if(store)setIcons(store.settings.logo)},[store?.settings.logo]);
 useEffect(()=>{document.title="لوحة إدارة المتجر | "+(store?.settings.name??storeName)},[store?.settings.name]);
 if(!store){
  if(mode&&!error)return <Login mode={mode} onLogin={()=>reload()}/>;
  return <div className="empty"><LockKeyhole className="stamp"/><h2>لوحة إدارة المتجر</h2>
   <p role="status">{error||"جارٍ التحقق من الحساب…"}</p>
   {error&&<button className="text-button" onClick={()=>reload()}>إعادة المحاولة</button>}
   <p><a href="/">فتح المتجر</a></p></div>;
 }
 const {settings:s}=store;
 return <div className="admin">
 <div className="admin-head pair"><a href="/"><Brand name={s.name} logo={s.logo}/></a><div className="owner-actions"><a className="text-button" href="/">عرض المتجر</a>{mode==="supabase"&&<button className="text-button" disabled={busy} onClick={logout}>تسجيل الخروج</button>}</div></div>
 <div className="pair admin-title"><h2>لوحة الإدارة</h2><button className="icon" aria-label="تحديث البيانات" onClick={()=>{if(discardSettings())reload()}} disabled={busy}><RefreshCw size={20}/></button></div>
 <Overview store={store} inventory={inventory} busy={busy} orders={orders} onSave={(next,revision)=>{
  setInventory(next);load({...store,revision});fail("");notify("تم حفظ كميات المخزون.");
 }}/>
 <div className="tabs">{["الطلبات","المنتجات","الأقسام","الإعدادات"].map((title,i)=><button key={i} disabled={busy} className={i===tab?"on":""} onClick={()=>{if(i!==tab&&!discardSettings())return;choose(i);notify("");fail("")}}>{[<Package key="o"/>,<ShoppingBag key="p"/>,<LayoutGrid key="c"/>,<Settings2 key="s"/>][i]}{title}</button>)}</div>
 {saved&&<p className="saved" role="status">{saved}</p>}{error&&<p className="error" role="alert">{error}</p>}
 {tab===0&&<Orders orders={orders} logo={s.logo} photos={store.orderPhotos} template={s.whatsappTemplate} store={s.name} change={order=>{
  list(current=>current.map(o=>o.id===order.id?order:o));notify("تم تحديث الطلب رقم "+numberOf(order.id,order.order_number));
 }}/>}
 {tab===1&&<Products store={store} inventory={inventory} busy={busy} updated={(result,message)=>{
  load(result.store);setInventory(result.inventory);fail("");notify(message);
 }}/>}
 {tab===2&&<Categories store={store} disabled={busy} pending={wait} done={result=>{load({...store,...result});fail("");notify("")}}/>}
 {tab===3&&<StoreSettings store={store} onEdit={setEdited} auth={mode==="supabase"} busy={busy} pending={wait} updated={result=>{
  load({...store,...result});fail("");notify("");
 }}/>}
 </div>
}

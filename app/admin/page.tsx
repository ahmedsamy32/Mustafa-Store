"use client";
import {useState,useEffect} from "react";
import {Package,ShoppingBag,Settings2,Plus,RefreshCw,Camera,Pencil,LockKeyhole,Eye,EyeOff} from "lucide-react";
import {Brand,Modal,Select} from "../ui";
import {storeName,request,categories,methods,numberOf,money,payments,states,normalize,type Product,type Order,type Store} from "@/lib/catalog";
import "./style.css";

async function upload(file:File){
 if(!file.type.startsWith("image/")||file.size>16000000)throw new Error("اختار صورة حجمها أقل من ١٦ ميجابايت.");
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement("canvas"),scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
 canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const body=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/webp",.89));
 if(!body)throw new Error("تعذّر معالجة الصورة.");
 const r=await fetch("/api/upload",{method:"POST",headers:{"Content-Type":"image/webp"},body});
 if(!r.ok)throw new Error("تعذّر رفع الصورة. جرّب صورة أصغر.");
 return (await r.json() as {photo:string}).photo;
}

function ProductEditor({p,create,done,close}:{p:Product;create:boolean;done:(p:Product)=>void;close:()=>void}){
 const [busy,wait]=useState(false),[issue,alert]=useState(""),[photo,setPhoto]=useState(p.photo);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  const value={id:p.id,name:data.get("name"),category:Number(data.get("category")),price:Number(data.get("price")),old:Number(data.get("old")),description:data.get("description"),shown:data.has("shown"),recent:data.has("recent"),photo};
  if(!photo)return alert("اختار صورة المنتج.");
  if(value.old&&value.old<=value.price)return alert("السعر قبل الخصم لازم يكون أكبر من سعر البيع.");
  wait(true);alert("");
  try{done(await request("admin",{type:"product",value,create}))}catch(e){alert((e as Error).message)}finally{wait(false)}
 }
 return <Modal title={create?"إضافة منتج":"تعديل المنتج"} close={close}>
 <form className="pad" onSubmit={submit}>
 <fieldset disabled={busy}>
 <label className="file">{photo?<img src={photo} alt="صورة المنتج"/>:<Camera/>} {photo?"تغيير الصورة":"اختيار صورة"}
 <input type="file" accept="image/*" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;wait(true);alert("");try{setPhoto(await upload(file))}catch(err){alert((err as Error).message)}finally{wait(false)}}}/></label>
 <label>اسم المنتج<input name="name" required minLength={2} maxLength={80} defaultValue={p.name}/></label>
 <label>القسم<Select name="category" defaultValue={p.category}>{categories.map((name,i)=><option key={i} value={i}>{name}</option>)}</Select></label>
 <div className="split"><label>سعر البيع بالجنيه<input name="price" type="number" min="1" max="500000" required defaultValue={p.price||""}/></label>
 <label>قبل الخصم (اختياري)<input name="old" type="number" min="0" max="999999" defaultValue={p.old||""}/></label></div>
 <label>التفاصيل<textarea rows={3} maxLength={800} name="description" defaultValue={p.description}/></label>
 <label className="checklabel"><input type="checkbox" defaultChecked={p.recent} name="recent"/>إضافة إلى «وصل حديثًا»</label>
 <label className="checklabel"><input type="checkbox" defaultChecked={p.shown} name="shown"/>عرض المنتج للبيع</label>
 {issue&&<p className="error" role="alert">{issue}</p>}
 <button className="primary wide">{busy?"جارٍ الحفظ…":"حفظ المنتج"}</button>
 </fieldset></form></Modal>
}

function OrderCard({o,change}:{o:Order;change:(order:Order)=>void}){
 const [err,fail]=useState(""),[busy,wait]=useState(false);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();const data=new FormData(e.currentTarget);
  wait(true);fail("");
  try{change(await request("admin",{type:"order",id:o.id,status:data.get("status"),paid:data.has("paid")}))}catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 return <details className="order"><summary><bdi>#{numberOf(o.id)}</bdi> · {o.customer.name} · {money(o.total)} · {states[o.status]} · {payments[o.payment]}</summary>
 <time>{new Date(o.created).toLocaleString("ar-EG",{timeZone:"Africa/Cairo"})}</time>
 <p><bdi>{o.customer.phone}</bdi> · {o.customer.city} · {o.customer.address}</p><p>{o.customer.note}</p>
 {o.items.map(p=><div key={p.id} className="pair">{p.name} × {p.count}<span>{money(p.price*p.count)}</span></div>)}
 <div className="pair">الشحن<span>{money(o.shipping)}</span></div>
 <div className="pair"><b>{methods[o.method]}</b><b>{money(o.total)}</b></div>
 {o.reference&&<p className="transfer">رقم عملية التحويل <bdi>{o.reference}</bdi>. راجع وصول المبلغ في حسابك قبل اعتماد الدفع.</p>}
 <form onSubmit={submit}>
 {o.method!=="card"&&o.payment!=="paid"&&<label className="checklabel"><input type="checkbox" name="paid"/>تأكدت من استلام المبلغ بالكامل</label>}
 <label>حالة الطلب<Select name="status" defaultValue={o.status}>{Object.entries(states).map(([v,k])=><option key={v} value={v}>{k}</option>)}</Select></label>
 {err&&<p role="alert" className="error">{err}</p>}
 <button disabled={busy} className="primary">حفظ حالة الطلب</button>
 </form></details>
}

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
    <p className="muted">سجّل الدخول بحساب المالك لإدارة المنتجات والطلبات.</p>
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
 const [tab,choose]=useState(0),[active,edit]=useState<Product|null>(null),[query,search]=useState(""),[more,pages]=useState(false),[saved,notify]=useState("");
 async function reload(offset=0){
  fail("");wait(true);notify("");
  try{
   const r=await request("admin?offset="+offset);load(r.store);setMode(r.loginMode);
   list(offset?[...orders,...r.orders]:r.orders);pages(r.orders.length===50);
  }catch(e){
   const err=e as Error & {status?:number;loginMode?:LoginMode};
   if(err.status===403){load(null);list([]);edit(null);setMode(err.loginMode??"unconfigured")}
   else fail(err.message);
  }finally{wait(false)}
 }
 async function logout(){
  wait(true);fail("");
  try{
   await request("admin/session",{action:"logout"});
   load(null);list([]);edit(null);choose(0);search("");notify("");pages(false);
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{reload()},[]);
 useEffect(()=>{document.title="لوحة إدارة المتجر | "+(store?.settings.name??storeName)},[store?.settings.name]);
 if(!store){
  if(mode&&!error)return <Login mode={mode} onLogin={()=>reload()}/>;
  return <div className="empty"><LockKeyhole className="stamp"/><h2>لوحة إدارة المتجر</h2>
   <p role="status">{error||"جارٍ التحقق من الحساب…"}</p>
   {error&&<button className="text-button" onClick={()=>reload()}>إعادة المحاولة</button>}
   <p><a href="/">فتح المتجر</a></p></div>;
 }
 const {products,settings:s,revision}=store;
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!store)return;
  const data=new FormData(e.currentTarget);
  const value={name:data.get("name"),whatsapp:data.get("whatsapp"),shipping:Number(data.get("shipping")),instapay:data.get("instapay"),cash:data.get("cash"),cards:data.has("cards")};
  wait(true);fail("");notify("");
  try{const updated=await request("admin",{type:"settings",value,revision});load({...store,...updated});notify("تم حفظ إعدادات المتجر.")}catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 const filtered=products.filter(p=>normalize(p.name+" "+categories[p.category]).includes(normalize(query)));
 return <div className="admin">
 <div className="admin-head pair"><a href="/"><Brand name={s.name}/></a><div className="owner-actions"><a className="text-button" href="/">عرض المتجر</a>{mode==="supabase"&&<button className="text-button" disabled={busy} onClick={logout}>تسجيل الخروج</button>}</div></div>
 <div className="pair"><h2>لوحة الإدارة</h2><button className="icon" aria-label="تحديث البيانات" onClick={()=>reload()} disabled={busy}><RefreshCw size={20}/></button></div>
 <div className="tabs">{["الطلبات","المنتجات","الإعدادات"].map((title,i)=><button key={i} className={i===tab?"on":""} onClick={()=>{choose(i);notify("");fail("")}}>{[<Package key="o"/>,<ShoppingBag key="p"/>,<Settings2 key="s"/>][i]}{title}</button>)}</div>
 {saved&&<p className="saved" role="status">{saved}</p>}{error&&<p className="error" role="alert">{error}</p>}
 {tab===0&&<section>{!orders.length&&<div className="empty"><Package className="stamp"/><h3>لا توجد طلبات حتى الآن</h3><p>أول طلب هيوصل هنا بمجرد تسجيله في المتجر.</p></div>}
 {orders.map(o=><OrderCard key={o.id} o={o} change={order=>{list(orders.map(x=>x.id===o.id?order:x));notify("تم تحديث الطلب رقم "+numberOf(o.id))}}/>)}
 {more&&<button disabled={busy} className="secondary" onClick={()=>reload(orders.length)}>طلبات أقدم</button>}</section>}
 {tab===1&&<section>
 <div className="pair"><h3>المنتجات ({products.length})</h3><button className="primary" onClick={()=>edit({id:crypto.randomUUID(),category:0,name:"",photo:"",price:0,old:0,shown:true,recent:true,description:""})}><Plus size={18}/>إضافة منتج</button></div>
 <input placeholder="بحث بالاسم أو القسم" aria-label="البحث في المنتجات" value={query} onChange={e=>search(e.target.value)}/>
 {filtered.map(p=><div className="row" key={p.id}><img src={p.photo} alt=""/><div className="row-info">{p.name}<small>{categories[p.category]} · {p.shown?"معروض":"مخفي"}</small><b>{money(p.price)}</b></div><button className="icon" aria-label={"تعديل "+p.name} onClick={()=>edit(p)}><Pencil size={20}/></button></div>)}
 {!filtered.length&&<p>لا توجد نتائج.</p>}</section>}
 {tab===2&&<form className="settings" onSubmit={save} key={revision}>
 <h3>بيانات المتجر</h3>
 <label>الاسم الظاهر في المتجر<input name="name" dir="auto" defaultValue={s.name} maxLength={36} required/></label>
 <div className="split"><label>واتساب للتواصل<input type="tel" dir="ltr" name="whatsapp" defaultValue={s.whatsapp} placeholder="01XXXXXXXXX"/></label>
 <label>شحن الطلب بالجنيه<input name="shipping" type="number" required min={0} max={5000} defaultValue={s.shipping}/></label></div>
 <h3>الدفع والتحويلات</h3><p className="muted">الدفع عند الاستلام متاح دائمًا. اترك أي حقل فارغًا لإخفاء وسيلة التحويل. بيانات الاستلام هتظهر للعملاء، واحتساب المبلغ كمدفوع بيتم بعد مراجعتك.</p>
 <div className="split"><label>إنستا باي<input dir="ltr" name="instapay" placeholder="name@instapay" defaultValue={s.instapay}/></label><label>فودافون كاش<input type="tel" dir="ltr" name="cash" placeholder="01XXXXXXXXX" defaultValue={s.cash}/></label></div>
 <label className="checklabel"><input type="checkbox" name="cards" defaultChecked={s.cards&&store.cardReady} disabled={!store.cardReady}/>قبول البطاقات من خلال Paymob</label>
 {!store.cardReady&&<p className="muted">الدفع بالبطاقة متوقف لحين ربط حساب التاجر وإعداد رابط عام لاستقبال إشعارات الدفع. مفاتيح الدفع تُحفظ على الخادم فقط.</p>}
 <button className="primary" disabled={busy}>{busy?"جارٍ الحفظ…":"حفظ الإعدادات"}</button>
 </form>}
 {active&&<ProductEditor p={active} create={!products.some(p=>p.id===active.id)} close={()=>edit(null)} done={p=>{load({...store,products:products.some(x=>x.id===p.id)?products.map(x=>x.id===p.id?p:x):[p,...products]});edit(null);search("");notify("تم حفظ المنتج.")}}/>}
 </div>
}

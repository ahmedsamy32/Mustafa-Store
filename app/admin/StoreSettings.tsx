"use client";
import {useEffect,useRef,useState} from "react";
import {GalleryHorizontal,Plus,Pencil,Check,X,CheckCircle2,CreditCard,ImagePlus,MessageCircle,RotateCcw,Save,Search,ShieldCheck,Store as Shop,Trash2,Truck} from "lucide-react";
import {digits,cleanRegion,regionKey,regionLimit,validRegion,mobile,networkKeys,networks,normalize,request,validSocial,type Settings,type Store} from "@/lib/catalog";
import {defaultMessage,orderMessage} from "@/lib/order-tools";
import {AdminAccount} from "./AdminAccount";
import {upload} from "./upload-image";
import {HeroEditor} from "./HeroEditor";
import {heroImageAllowed,heroLinkAllowed} from "@/lib/hero";
import {useStoreAppearance} from "../StoreAppearance";
import "./settings.css";

const sections=[
 {id:"brand",label:"الهوية",title:"بيانات المتجر والهوية",icon:Shop},
 {id:"hero",label:"واجهة المتجر",title:"شرائح البانر الرئيسي",icon:GalleryHorizontal},
 {id:"shipping",label:"الشحن",title:"الشحن والتوصيل",icon:Truck},
 {id:"payment",label:"الدفع",title:"الدفع والتحويلات",icon:CreditCard},
 {id:"message",label:"واتساب",title:"قالب رسالة واتساب",icon:MessageCircle},
 {id:"account",label:"الحساب",title:"الأمان وحساب الإدارة",icon:ShieldCheck}
] as const;
type Tab=typeof sections[number]["id"];
type Props={store:Store;onEdit:(changed:boolean)=>void;auth:boolean;busy:boolean;pending:(b:boolean)=>void;updated:(next:Pick<Store,"settings"|"revision"|"categories">)=>void};
function snapshot(s:Settings){
 return {name:s.name,whatsapp:s.whatsapp,logo:s.logo??"",heroSlides:s.heroSlides??[],
  social:Object.fromEntries(networkKeys.map(k=>[k,s.social?.[k]??""])),
  shipping:String(s.shipping),free:String(s.freeShippingFrom??""),fee:String(s.codFee??0),
  regions:(s.shippingRegions??[]).map(name=>({name,rate:String(s.shippingRates?.[name]??""),enabled:!s.disabledRegions?.includes(name)})),
  cash:s.cash,instapay:s.instapay,cards:s.cards,open:s.ordersOpen!==false,message:s.whatsappTemplate??""};
}
function Toggle({label,active,onChange,disabled=false}:{label:string;active:boolean;onChange:()=>void;disabled?:boolean}){
 return <button type="button" className="prefs-toggle" role="switch" aria-label={label} aria-checked={active} disabled={disabled} onClick={onChange}><span/></button>;
}
function Amount({label,name,value,change,hint,required=false}:{label:string;name:string;value:string;change:(v:string)=>void;hint?:string;required?:boolean}){
 return <label>{label}<span className="prefs-amount">
  <input type="text" inputMode="numeric" dir="ltr" name={name} placeholder={hint} value={value} maxLength={7} required={required} onChange={e=>change(digits(e.target.value))}/>
  <span>ج.م</span></span></label>;
}
function MessageEditor({value,change}:{value:string;change:(s:string)=>void}){
 const field=useRef<HTMLTextAreaElement>(null);
 function insert(token:string){
  const el=field.current!;
  const from=el.selectionStart,to=el.selectionEnd;
  const next=value.slice(0,from)+token+value.slice(to);
  if(next.length>600)return;
  change(next);el.focus();
  requestAnimationFrame(()=>el.setSelectionRange(from+token.length,from+token.length));
 }
 return <div className="prefs-message">
  <div>
   <label>نص الرسالة<textarea name="whatsappTemplate" rows={6} ref={field} maxLength={600} value={value} onChange={e=>change(e.target.value)} placeholder={defaultMessage}/></label>
   <div className="prefs-tokens">{[["الاسم","{name}"],["رقم الطلب","{order}"],["الحالة","{status}"]].map(([label,token])=>
    <button type="button" key={token} onClick={()=>insert(token)}>{label} <bdi dir="ltr">{token}</bdi></button>)}</div>
   <p className="prefs-help">اختيار أحد المتغيرات يضيفه عند المؤشر. يظهر القالب الافتراضي عند ترك النص فارغًا.</p>
  </div>
  <div className="prefs-preview">
   <h4><MessageCircle size={17}/>معاينة الرسالة</h4>
   <div aria-live="polite">{orderMessage(value,{name:"نور",order:"MS-1001",status:"تم الشحن"})}</div>
   <small>بيانات توضيحية للمعاينة فقط</small>
  </div>
 </div>;
}
const amountOK=(text:string,max=5000)=>/^\d+$/.test(text)&&Number(text)<=max;

export default function StoreSettings({store,auth,busy,pending,updated,onEdit}:Props){
 const {apply}=useStoreAppearance();
 const s=store.settings;
 const [form,set]=useState(()=>snapshot(s)),[tab,choose]=useState<Tab>("brand"),[query,search]=useState("");
 const [file,pick]=useState<File>(),[preview,setPreview]=useState("");
 const [error,fail]=useState(""),[toast,notify]=useState("");
 const input=useRef<HTMLInputElement>(null);
 const dirty=!!file||JSON.stringify(form)!==JSON.stringify(snapshot(s));
 const section=sections.find(t=>t.id===tab)!;
 const [editing,edit]=useState<number|null>(null);
 const regionTable=useRef<HTMLDivElement>(null);
 const filtered=form.regions.map((r,index)=>({...r,index})).filter(r=>r.index===editing||normalize(r.name).includes(normalize(query)));
 const account=tab==="account";
 useEffect(()=>{onEdit(dirty)},[dirty,onEdit]);
 useEffect(()=>{set(snapshot(s));edit(null);pick(undefined);fail("")},[s]);
 function patch(change:Partial<typeof form>){fail("");notify("");set(v=>({...v,...change}))}
 function region(index:number,change:Partial<typeof form.regions[number]>){
  patch({regions:form.regions.map((r,i)=>i===index?{...r,...change}:r)});
 }
 function addRegion(){
  search("");edit(0);
  patch({regions:[{name:"",rate:"",enabled:true},...form.regions]});
  if(regionTable.current)regionTable.current.scrollTop=0;
 }
 function removeRegion(index:number){
  const {name}=form.regions[index];
  if(name.trim()&&!window.confirm("حذف «"+name.trim()+"» من محافظات الشحن؟ ستظل الطلبات السابقة كما هي."))return;
  edit(null);
  patch({regions:form.regions.filter((_,i)=>i!==index)});
 }
 function reset(){set(snapshot(s));edit(null);pick(undefined);search("");fail("");notify("")}
 useEffect(()=>{
  if(!file){setPreview("");return}
  const url=URL.createObjectURL(file);setPreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 useEffect(()=>{
  if(!toast)return;
  const id=setTimeout(()=>notify(""),4200);
  return ()=>clearTimeout(id);
 },[toast]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
  window.addEventListener("beforeunload",warn);
  return ()=>window.removeEventListener("beforeunload",warn);
 },[dirty]);
 function invalid(target:Tab,message:string){choose(target);fail(message)}
 async function save(){
  if(!dirty||busy||account)return;
  if(!form.name.trim())return invalid("brand","اسم المتجر مطلوب.");
  if(form.whatsapp&&!mobile.test(form.whatsapp))return invalid("brand","يلزم رقم واتساب مصري من 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015.");
  for(const key of networkKeys)if(!validSocial(key,form.social[key].trim()))return invalid("brand","يجب أن يبدأ رابط "+networks[key]+" بـ https://");
  for(const [i,slide] of form.heroSlides.entries()){
   const prefix="الشريحة "+(i+1)+"، ";
   if(!slide.title.trim())return invalid("hero",prefix+"العنوان الرئيسي مطلوب.");
   if(slide.image.trim()&&!heroImageAllowed(slide.image.trim()))return invalid("hero",prefix+"يرجى رفع صورة أو إدخال رابط صورة آمن.");
   if(Boolean(slide.cta.trim())!==Boolean(slide.href.trim()))return invalid("hero",prefix+"يلزم إدخال نص الزر ورابطه معًا أو تركهما فارغين.");
   if(slide.href.trim()&&!heroLinkAllowed(slide.href.trim()))return invalid("hero",prefix+"يلزم مسار داخل المتجر يبدأ بـ / أو رابط HTTPS.");
  }
  if(!amountOK(form.shipping))return invalid("shipping","يجب أن تتراوح قيمة الشحن بين 0 و5000 جنيه.");
  if(form.free&&(!amountOK(form.free,1000000)||!Number(form.free)))return invalid("shipping","حد الشحن المجاني من 1 إلى 1000000 جنيه، ويمكن تركه فارغًا.");
  const names=form.regions.map(r=>cleanRegion(r.name));
  const seen=new Set<string>();
  for(const [index,name] of names.entries()){
   const key=regionKey(name);
   if(!validRegion(name)||seen.has(key)){
    search("");edit(index);
    return invalid("shipping",seen.has(key)?"اسم المحافظة مكرر. يرجى اختيار اسم مختلف.":"يلزم اسم محافظة صحيح من حرفين إلى 60 حرفًا.");
   }
   seen.add(key);
  }
  const regions=form.regions.map((r,i)=>({...r,name:names[i]}));
  const bad=form.regions.find(r=>r.rate!==""&&!amountOK(r.rate));
  if(bad){search(bad.name);return invalid("shipping","سعر الشحن المسموح به في "+bad.name+" من 0 إلى 5000 جنيه.")}
  if(!amountOK(form.fee||"0"))return invalid("payment","رسوم الاستلام من 0 إلى 5000 جنيه.");
  if(form.cash&&!mobile.test(form.cash))return invalid("payment","يلزم رقم فودافون كاش مصري صحيح من 11 رقمًا.");
  if(form.instapay&&!/^[a-z0-9._-]+@instapay$/i.test(form.instapay.trim())&&!mobile.test(form.instapay))return invalid("payment","يرجى مراجعة عنوان إنستا باي أو رقم الموبايل.");
  pending(true);fail("");
  try{
   const value:Settings={
    name:form.name.trim(),whatsapp:form.whatsapp,logo:file?await upload(file):form.logo,heroSlides:form.heroSlides,
    social:Object.fromEntries(networkKeys.map(k=>[k,form.social[k].trim()]).filter(([,v])=>v)),
    shipping:Number(form.shipping),freeShippingFrom:form.free?Number(form.free):null,
    shippingRegions:names,
    shippingRates:Object.fromEntries(regions.filter(r=>r.rate!=="").map(r=>[r.name,Number(r.rate)])),
    disabledRegions:regions.filter(r=>!r.enabled).map(r=>r.name),
    cash:form.cash,instapay:form.instapay.trim(),codFee:Number(form.fee),cards:form.cards&&store.cardReady,
    ordersOpen:form.open,whatsappTemplate:form.message.trim()
   };
   const result=await request("admin",{type:"settings",value,revision:store.revision});
   if(!result.settings||result.revision!==store.revision+1)throw new Error("تعذّر تأكيد حفظ الإعدادات. يرجى تحديث الصفحة للتحقق.");
   updated(result);set(snapshot(result.settings));pick(undefined);notify("تم حفظ إعدادات المتجر.");
   apply(result.settings,true);
  }catch(e){fail((e as Error).message)}finally{pending(false)}
 }
 return <section className={"preferences"+(dirty&&!account?" modified":"")} aria-label="إعدادات المتجر">
  <div className="prefs-nav" role="group" aria-label="أقسام الإعدادات">
   {sections.map(({id,icon:Icon,label,title})=><button key={id} disabled={busy} aria-pressed={tab===id} title={title}
    onClick={()=>{choose(id);fail("");notify("")}}><Icon size={18}/><span>{label}</span></button>)}
  </div>
  <div className="prefs-card">
   <div className="prefs-heading"><section.icon size={20}/><h3>{section.title}</h3></div>
   {account?(auth?<AdminAccount busy={busy} pending={pending} success={notify}/>:<p className="prefs-help">يُدار الحساب عبر بوابة تسجيل الدخول. تعديل بيانات المالك متاح عند تفعيل Supabase Auth.</p>):
   <fieldset disabled={busy} className="prefs-body">
    {tab==="hero"&&<HeroEditor slides={form.heroSlides} onChange={heroSlides=>patch({heroSlides})} busy={busy} onUploading={pending}/>}
    {tab==="brand"&&<>
     <div className="prefs-brand">
      <div className="prefs-logo">{preview||form.logo?<img src={preview||form.logo} alt="معاينة شعار المتجر"/>:<Shop size={27}/>}</div>
      <div><h4>شعار المتجر <small>اختياري</small></h4>
       <input ref={input} type="file" accept="image/*" hidden aria-label="ملف الشعار" onChange={e=>{
        const logo=e.target.files?.[0];e.target.value="";
        if(!logo)return;
        if(!logo.type.startsWith("image/")||logo.size>16000000)return fail("يرجى اختيار صورة أصغر من 16 ميجابايت.");
        pick(logo);fail("");
       }}/>
       <div className="prefs-logo-actions"><button type="button" onClick={()=>input.current?.click()}><ImagePlus size={16}/>{preview||form.logo?"تغيير الشعار":"رفع شعار"}</button>
       {(file||form.logo)&&<button type="button" onClick={()=>{pick(undefined);patch({logo:""})}}><Trash2 size={15}/>إزالة</button>}</div>
      </div>
     </div>
     <div className="prefs-pair">
      <label>الاسم الظاهر في المتجر<input name="name" value={form.name} dir="auto" required maxLength={36} onChange={e=>patch({name:e.target.value})}/></label>
      <label>واتساب للتواصل<input name="whatsapp" value={form.whatsapp} type="tel" dir="ltr" placeholder="01XXXXXXXXX" maxLength={16} onChange={e=>patch({whatsapp:digits(e.target.value)})}/></label>
     </div>
     <h4 className="prefs-divider">روابط التواصل الاجتماعي</h4>
     <div className="prefs-pair">{networkKeys.map(k=><label key={k}>{networks[k]}<input type="url" name={k} dir="ltr" maxLength={500} placeholder={"https://"+k+".com/"} value={form.social[k]} onChange={e=>patch({social:{...form.social,[k]:e.target.value}})}/></label>)}</div>
     <p className="prefs-help">تظهر الروابط المحفوظة في أسفل المتجر. يمكن إخفاء أي رابط بترك حقله فارغًا.</p>
    </>}
    {tab==="shipping"&&<>
     <div className="prefs-pair">
      <Amount label="سعر الشحن الافتراضي" name="shipping" value={form.shipping} change={shipping=>patch({shipping})} required/>
      <Amount label="حد الشحن المجاني (اختياري)" name="freeShippingFrom" value={form.free} hint="بدون حد" change={free=>patch({free})}/>
     </div>
     <p className="prefs-help">يتوقف احتساب الشحن عندما يصل مجموع المنتجات إلى الحد المحدد. تظل رسوم الدفع عند الاستلام مستقلة.</p>
     <div className="prefs-regions">
      <div className="prefs-region-title">
       <h4>محافظات الشحن <bdi dir="ltr">({form.regions.length})</bdi></h4>
       <button type="button" className="region-add" disabled={form.regions.length>=regionLimit} onClick={addRegion}><Plus size={17}/>إضافة محافظة</button>
       <div><Search size={16}/><input type="search" aria-label="بحث عن محافظة" placeholder="بحث عن محافظة" value={query} onChange={e=>{edit(null);search(e.target.value)}}/></div>
      </div>
      <p className="prefs-help">عند ترك السعر فارغًا يُطبّق السعر الافتراضي. القيمة 0 تعني شحنًا مجانيًا. إيقاف المحافظة يمنع الطلبات الجديدة إليها.</p>
      {!form.regions.some(r=>r.enabled)&&<p className="prefs-notice">لا توجد محافظة متاحة للتوصيل. سيتوقف استقبال الطلبات حتى تفعيل محافظة واحدة على الأقل.</p>}
      {form.regions.length>=regionLimit&&<p className="prefs-help">تم بلوغ الحد الأقصى لعدد المحافظات ({regionLimit}).</p>}
      <div className="prefs-table" ref={regionTable}>
       <table aria-label="أسعار الشحن حسب المحافظة">
        <thead><tr><th>المحافظة</th><th>السعر (ج.م)</th><th>التوصيل</th><th>إجراءات</th></tr></thead>
        <tbody>{filtered.map(({name,rate,enabled,index})=><tr key={index}>
         <th scope="row">{editing===index?
          <input type="text" name="regionName" aria-label="اسم المحافظة" autoFocus maxLength={60} placeholder="اسم المحافظة"
           value={name} onChange={e=>region(index,{name:e.target.value})}
           onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();edit(null)}}}/>:
          <bdi>{name.trim()||"بدون اسم"}</bdi>}</th>
         <td><input inputMode="numeric" type="text" dir="ltr" maxLength={4} aria-label={"سعر الشحن في "+name} placeholder={form.shipping||"0"} value={rate} onChange={e=>region(index,{rate:digits(e.target.value)})}/></td>
         <td><Toggle label={"التوصيل إلى "+name} active={enabled} onChange={()=>region(index,{enabled:!enabled})}/></td>
         <td><div className="region-actions">
          {editing===index?<button type="button" aria-label="إنهاء التعديل" title="إنهاء التعديل" onClick={()=>edit(null)}><Check size={17}/></button>:
           <button type="button" aria-label={"تعديل "+name} title="تعديل الاسم" onClick={()=>edit(index)}><Pencil size={16}/></button>}
          <button type="button" aria-label={"حذف "+name} title="حذف المحافظة" onClick={()=>removeRegion(index)}><Trash2 size={16}/></button>
         </div></td>
        </tr>)}</tbody>
       </table>
       {!filtered.length&&<p className="prefs-help">{form.regions.length?"لا توجد محافظة مطابقة.":"يمكن إضافة محافظة وتحديد تكلفة التوصيل إليها."}</p>}
      </div>
     </div>
    </>}
    {tab==="payment"&&<>
     <div className="prefs-switch-line"><div><h4>استقبال الطلبات الجديدة</h4>
      <p className="prefs-help">{form.open?"إيقاف استقبال الطلبات يفعّل وضع الصيانة.":"وضع الصيانة مفعّل. يبقى التصفّح وتتبّع الطلبات متاحين."}</p></div>
      <Toggle label="استقبال الطلبات الجديدة" active={form.open} onChange={()=>patch({open:!form.open})}/></div>
     <div className="prefs-pair">
      <Amount label="رسوم الدفع عند الاستلام" name="codFee" value={form.fee} change={fee=>patch({fee})}/>
     </div>
     <h4 className="prefs-divider">التحويلات اليدوية</h4>
     <div className="prefs-pair">
      <label>إنستا باي<input dir="ltr" name="instapay" placeholder="name@instapay" maxLength={85} value={form.instapay} onChange={e=>patch({instapay:digits(e.target.value)})}/></label>
      <label>فودافون كاش<input type="tel" dir="ltr" name="cash" placeholder="01XXXXXXXXX" maxLength={16} value={form.cash} onChange={e=>patch({cash:digits(e.target.value)})}/></label>
     </div>
     <p className="prefs-help">يمكن إخفاء وسيلة التحويل بترك حقلها فارغًا. تظهر بيانات الاستلام للعملاء، ويُعتمد الدفع بعد مراجعة التحويل.</p>
     <div className="prefs-switch-line"><div><h4>قبول البطاقات عبر Paymob</h4>
      {!store.cardReady&&<p className="prefs-help">الدفع بالبطاقة متوقف لحين ربط حساب التاجر وإعداد رابط عام لاستقبال إشعارات الدفع. تبقى مفاتيح الدفع على الخادم.</p>}</div>
      <Toggle label="قبول البطاقات عبر Paymob" disabled={!store.cardReady} active={form.cards&&store.cardReady} onChange={()=>patch({cards:!form.cards})}/></div>
    </>}
    {tab==="message"&&<MessageEditor value={form.message} change={message=>patch({message})}/>}
    {error&&!dirty&&<p className="error" role="alert">{error}</p>}
   </fieldset>}
  </div>
  {dirty&&!account&&<div className="prefs-save">
   {error?<p className="error" role="alert">{error}</p>:<span>توجد تغييرات لم تُحفظ</span>}
   <button type="button" className="primary" disabled={busy} onClick={save}><Save size={16}/>{busy?"جارٍ الحفظ…":"حفظ الإعدادات"}</button>
   <button type="button" className="secondary" disabled={busy} onClick={reset}><RotateCcw size={16}/>تراجع</button>
  </div>}
  {toast&&<div className="prefs-toast" role="status"><CheckCircle2 size={20}/>{toast}<button type="button" aria-label="إغلاق الإشعار" onClick={()=>notify("")}><X size={17}/></button></div>}
 </section>;
}

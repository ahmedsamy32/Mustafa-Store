"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,ImagePlus,Plus,ShoppingBag,Trash2,X} from "lucide-react";
import {defaultSlides,heroImageAllowed,heroLinkAllowed,type HeroSlide} from "@/lib/hero";
import {upload} from "./upload-image";
import "./hero-editor.css";

type Props={
 slides:HeroSlide[];
 onChange:(slides:HeroSlide[])=>void;
 busy:boolean;
 onUploading:(pending:boolean)=>void;
};

const limit=12;
const fallback=defaultSlides[0].image;

function SlideImage({src,preview=false}:{src:string;preview?:boolean}){
 const [failed,setFailed]=useState("");
 const broken=!!src&&src===failed;
 const image=src&&!broken?src:fallback;
 return <>
  <img key={image} src={image} alt={preview?"معاينة صورة البانر":""} referrerPolicy="no-referrer"
   onError={image===fallback?undefined:()=>setFailed(image)}/>
  {preview&&broken&&<span role="status" className="hero-edit-broken">تعذّر تحميل الصورة. تظهر الصورة الافتراضية.</span>}
 </>;
}

export function HeroEditor({slides,onChange,busy,onUploading}:Props){
 const items=slides.length?slides:defaultSlides;
 const [selected,select]=useState(0);
 const [preview,setPreview]=useState(""),[error,fail]=useState("");
 const picker=useRef<HTMLInputElement>(null);
 const active=useRef<HTMLButtonElement>(null);
 const index=Math.min(selected,items.length-1);
 const slide=items[index];
 const validImage=!slide.image||heroImageAllowed(slide.image);
 const invalidButton=!!slide.cta.trim()!==!!slide.href.trim();
 const invalidLink=!!slide.href.trim()&&!heroLinkAllowed(slide.href.trim());

 useEffect(()=>{
  const button=active.current,strip=button?.parentElement;
  if(!button||!strip)return;
  const bounds=strip.getBoundingClientRect(),rect=button.getBoundingClientRect();
  if(rect.left<bounds.left||rect.right>bounds.right)strip.scrollLeft+=rect.left-bounds.left+(rect.width-bounds.width)/2;
 },[index,items.length]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);

 function choose(position:number){
  fail("");select(position);
 }
 function change(patch:Partial<HeroSlide>){
  fail("");
  onChange(items.map((item,i)=>i===index?{...item,...patch}:item));
 }
 function add(){
  if(items.length>=limit)return;
  onChange([...items,{image:"",title:"",subtitle:"",cta:"",href:""}]);
  choose(items.length);
 }
 function move(offset:number){
  const next=index+offset;
  if(next<0||next>=items.length)return;
  const ordered=[...items];
  [ordered[index],ordered[next]]=[ordered[next],ordered[index]];
  onChange(ordered);choose(next);
 }
 function remove(){
  const remaining=items.filter((_,i)=>i!==index);
  onChange(remaining);choose(Math.max(0,Math.min(index,remaining.length-1)));
 }
 async function pick(file:File){
  if(!file.type.startsWith("image/")||file.size>16000000){
   fail("يرجى اختيار صورة لا يتجاوز حجمها 16 ميجابايت.");return;
  }
  fail("");onUploading(true);
  try{
   setPreview(URL.createObjectURL(file));
   const image=await upload(file);
   if(!image||!heroImageAllowed(image))throw new Error("تعذّر تأكيد رفع الصورة.");
   change({image});
  }catch(err){
   fail(err instanceof Error&&/[\u0600-\u06ff]/.test(err.message)?err.message:"تعذّر رفع الصورة. يرجى اختيار صورة أخرى.");
  }finally{
   setPreview("");onUploading(false);
  }
 }
 return <fieldset className="hero-edit" disabled={busy||!!preview} aria-label="إدارة شرائح البانر">
  <div className="hero-edit-head">
   <h4>شرائح البانر <small dir="ltr">{items.length} / {limit}</small></h4>
   <button type="button" className="hero-edit-add" disabled={items.length>=limit} onClick={add}><Plus size={16}/>إضافة شريحة</button>
  </div>
  <div className="hero-edit-tabs" role="group" aria-label="اختيار الشريحة">
   {items.map((item,i)=><button key={i} type="button" ref={i===index?active:undefined}
    aria-pressed={i===index} onClick={()=>choose(i)} aria-label={"الشريحة "+(i+1)+" "+item.title}>
    <SlideImage src={heroImageAllowed(item.image)?item.image:""}/>
    <span><small>الشريحة {i+1}</small><strong>{item.title.trim()||"بدون عنوان"}</strong></span>
   </button>)}
  </div>
  <div className="hero-edit-tools">
   <button type="button" disabled={index===0} onClick={()=>move(-1)}><ArrowRight size={16}/>تقديم</button>
   <button type="button" disabled={index===items.length-1} onClick={()=>move(1)}>تأخير<ArrowLeft size={16}/></button>
   <button type="button" className="hero-edit-delete" onClick={remove}><Trash2 size={16}/>حذف الشريحة</button>
  </div>
  {items.length===1&&<p className="prefs-help">حذف الشريحة الأخيرة يعيد الشرائح الافتراضية.</p>}
  <div className="hero-edit-pane">
   <div className="hero-edit-media">
    <div className="hero-edit-preview">
     <SlideImage preview src={preview||(validImage?slide.image:"")}/>
     <div aria-hidden="true">
      <strong dir="auto">{slide.title.trim()||"العنوان الرئيسي"}</strong>
      {slide.subtitle.trim()&&<span dir="auto">{slide.subtitle}</span>}
      {slide.cta.trim()&&<b><ShoppingBag size={12}/><bdi>{slide.cta}</bdi></b>}
     </div>
    </div>
    <div className="hero-edit-upload">
     <input ref={picker} type="file" accept="image/*" hidden name="heroImageFile" aria-label="ملف صورة الشريحة" onChange={e=>{
      const file=e.target.files?.[0];e.target.value="";
      if(file)void pick(file);
     }}/>
     <button type="button" onClick={()=>picker.current?.click()}><ImagePlus size={17}/>رفع صورة</button>
     {slide.image&&<button type="button" onClick={()=>change({image:""})}><X size={16}/>إزالة الصورة</button>}
    </div>
    {preview&&<p className="prefs-help" role="status">جارٍ رفع الصورة…</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <label>رابط الصورة
     <input type="text" inputMode="url" name="heroImage" dir="ltr" maxLength={2048} autoComplete="off" placeholder="https://"
      value={slide.image} aria-invalid={!validImage} onChange={e=>change({image:e.target.value.trim()})}/>
    </label>
    {validImage?<small>يمكن رفع صورة أفقية أو لصق رابط مباشر. تظهر الصورة الافتراضية عند ترك الحقل فارغًا.</small>:
     <p className="error" role="alert">يجب أن يبدأ رابط الصورة بـ https://</p>}
   </div>
   <div className="hero-edit-fields">
    <label>العنوان الرئيسي
     <input name="heroTitle" dir="auto" value={slide.title} required maxLength={100} onChange={e=>change({title:e.target.value})}/>
    </label>
    <label>النص الفرعي
     <textarea name="heroSubtitle" dir="auto" rows={2} maxLength={200} value={slide.subtitle} onChange={e=>change({subtitle:e.target.value})}/>
    </label>
    <label>نص الزر
     <input name="heroCta" dir="auto" maxLength={60} value={slide.cta} placeholder="التسوّق الآن" onChange={e=>change({cta:e.target.value})}/>
    </label>
    <label>رابط الزر
     <input type="text" name="heroHref" dir="ltr" inputMode="url" maxLength={2048} autoComplete="off" value={slide.href}
      aria-invalid={invalidLink} placeholder="/products" onChange={e=>change({href:e.target.value.trim()})}/>
    </label>
    {invalidLink?<p className="error" role="alert">يلزم مسار داخل المتجر أو رابط يبدأ بـ https://</p>:
     <small className={invalidButton?"hero-edit-hint":""}>يظهر الزر عند إدخال النص والرابط معًا. لإخفائه، يُترك الحقلان فارغين.</small>}
   </div>
  </div>
 </fieldset>;
}

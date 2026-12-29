"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Barcode,Printer,RefreshCw,ArrowLeft,ArrowRight,Boxes,Camera,ChevronDown,FileText,ImagePlus,Layers3,Plus,Save,Search,Tags,Trash2,Truck,X} from "lucide-react";
import {codeIndex,codeProblem,fillCodes,fillVariants,generateBarcode,generateSku} from "@/lib/product-codes";
import {BarcodeDialog,labelItems} from "./printing";
import {digits,money,request,type Product,type Store} from "@/lib/catalog";
import {combinations,slugify,statusOf,tokens,variantSum,type Details,type Variant} from "@/lib/products";
import {Select,Modal} from "../ui";
import type {CatalogResult} from "./Products";

type Props={product:Product;store:Store;mode:"create"|"edit"|"duplicate";quantity?:number;close:()=>void;done:(data:CatalogResult)=>void};
type Media={url:string;file?:File;uploaded?:string};
type Dimension="length"|"width"|"height";
type Choice={name:string;content:string};
const split=(choices:Choice[])=>choices.map(c=>({name:c.name.trim(),values:tokens(c.content)})).filter(o=>o.name&&o.values.length);
const comboKey=(values:string[])=>JSON.stringify(values);
const parseNumber=(s:string)=>s===""?undefined:Number(s);

import {upload} from "./upload-image";

export default function ProductEditor({product:p,store,mode,quantity,close,done}:Props){
 const d=p.details??{},create=mode!=="edit";
 const selected=store.categories.find(c=>c.id===p.category);
 const [root,setRoot]=useState(selected?.parent??p.category);
 const children=store.categories.filter(c=>c.parent===root);
 const [busy,wait]=useState(false),[issue,alert]=useState(""),[progress,report]=useState("");
 const [sale,price]=useState(String(p.price||"")),[cost,setCost]=useState(String(d.cost??""));
 const [media,update]=useState<Media[]>(()=>[p.photo,...d.gallery??[]].filter(Boolean).map(url=>({url})));
 const objectUrls=useRef<string[]>([]);
 const [choices,setChoices]=useState<Choice[]>(()=>d.options?.map(o=>({name:o.name,content:o.values.join("، ")}))??[]);
 const [name,setName]=useState(p.name);
 const reserved=useMemo(()=>codeIndex(store.products,p.id),[store.products,p.id]);
 const [codes,setCodes]=useState(()=>fillCodes(p,store.categories,reserved));
 const [automatic,setAutomatic]=useState(!d.sku);
 const [label,setLabel]=useState<number|null>(null);
 const [variants,modify]=useState<Map<string,Variant>>(()=>new Map(codes.variants.map(v=>[comboKey(v.values),v])));
 const manual=useRef(new Set(codes.variants.filter(v=>!v.sku.startsWith(codes.sku+"-")||!/^\d{2,}$/.test(v.sku.slice(codes.sku.length+1))).map(v=>v.id)));
 const [qty,setQty]=useState(String(quantity??""));
 const [slug,setSlug]=useState(d.slug??"");
 const options=split(choices),rows=combinations(options);
 const active=(rows??[]).map(values=>variants.get(comboKey(values))!);
 const parent={sku:codes.sku.trim(),barcode:codes.barcode.trim()};
 const problem=codeProblem([parent,...active],reserved);
 const missing=!parent.sku||!parent.barcode||active.some(v=>!v.sku?.trim()||!v.barcode);
 const invalid=problem||(missing?"يلزم رمز SKU وباركود للمنتج ولكل متغير. يمكن توليد الأكواد من قسم المخزون.":"");
 const sum=variantSum(active);
 function configure(next:Choice[]){
  const values=combinations(split(next))??[];
  const existing=values.map(values=>variants.get(comboKey(values))??{id:crypto.randomUUID(),values});
  const filled=fillVariants(parent,existing,reserved),changed=new Map(variants);
  for(const [i,v] of filled.entries()){
   if(existing[i].sku===undefined)manual.current.delete(v.id);
   changed.set(comboKey(v.values),v);
  }
  modify(changed);setChoices(next);alert("");
 }
 function changeSku(sku:string,auto=false){
  const next=new Map(variants);
  for(const [key,v] of variants){
   if(manual.current.has(v.id))continue;
   const suffix=v.sku?.match(/-\d{2,}$/)?.[0];
   if(suffix)next.set(key,{...v,sku:sku.trim().slice(0,58)+suffix});
  }
  modify(next);setAutomatic(auto);setCodes({...codes,sku});alert("");
 }
 function regenerate(category=root){
  try{
   const used=codeIndex([...store.products,{...p,details:{variants:active}}]);
   changeSku(generateSku(store.categories.find(c=>c.id===category),used,codes.sku),true);
  }catch(err){alert((err as Error).message)}
 }
 function newBarcode(row?:Variant){
  const used=codeIndex([...store.products,{...p,details:{...parent,variants:active}}]);
  const value=generateBarcode(used);
  if(row)variantChange(row.values,"barcode",value);
  else setCodes({...codes,barcode:value});
  alert("");
 }
 function preview(index:number){
  if(invalid)return alert(invalid);
  if(!name.trim()||Number(sale)<=0)return alert("يلزم اسم المنتج وسعر البيع قبل طباعة الباركود.");
  alert("");setLabel(index);
 }
 const margin=Number(sale)>0&&cost!==""?((Number(sale)-Number(cost))*100/Number(sale)).toFixed(1):null;
 useEffect(()=>()=>objectUrls.current.forEach(url=>URL.revokeObjectURL(url)),[]);
 function addImages(files:File[]){
  if(!files.length)return;
  if(media.length+files.length>13)return alert("يمكن إضافة صورة رئيسية و١٢ صورة أخرى.");
  if(files.some(file=>!file.type.startsWith("image/")||file.size>16000000))return alert("يجب أن يكون حجم كل صورة أقل من ١٦ ميجابايت.");
  alert("");
  update([...media,...files.map(file=>{
   const url=URL.createObjectURL(file);
   objectUrls.current.push(url);
   return {file,url};
  })]);
 }
 function move(index:number,next:number){
  const copy=media.slice();
  const [item]=copy.splice(index,1);
  copy.splice(next,0,item);
  update(copy);
 }
 function variantChange(values:string[],field:"sku"|"barcode"|"quantity"|"price",raw:string){
  const key=comboKey(values),old=variants.get(key)??{id:crypto.randomUUID(),values};
  if(field==="sku")manual.current.add(old.id);
  modify(new Map(variants).set(key,{...old,[field]:field==="sku"||field==="barcode"?raw:parseNumber(raw)}));
  alert("");
 }
 function dimension(key:Dimension,title:string){
  return <label>{title}<input type="number" min="0" max="1000000" step="any" name={key} dir="ltr" defaultValue={d[key]}/></label>
 }
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const data=new FormData(e.currentTarget);
  const text=(key:string)=>String(data.get(key)??"").trim();
  const number=(key:string)=>parseNumber(text(key));
  if(invalid)return alert(invalid);
  if(!media.length)return alert("الصورة الرئيسية للمنتج مطلوبة.");
  if(tokens(text("tags")).length>40||tokens(text("tags")).some(t=>t.length>50))return alert("الحد الأقصى ٤٠ وسمًا و٥٠ حرفًا لكل وسم.");
  if(options.some(option=>option.values.some(v=>v.length>48)))return alert("الحد الأقصى لكل قيمة من قيم الخيار ٤٨ حرفًا.");
  if(number("old")&&Number(text("old"))<=Number(sale))return alert("السعر قبل الخصم لازم يكون أكبر من سعر البيع.");
  if(!rows)return alert("الحد الأقصى ١٠٠ تركيبة من المتغيرات.");
  if(choices.some(c=>!!c.name.trim()!==!!tokens(c.content).length))return alert("يرجى إدخال اسم الخيار وقيمه أو حذف الخيار غير المكتمل.");
  if(new Set(options.map(o=>o.name)).size!==options.length)return alert("يجب أن يكون لكل خيار اسم مختلف.");
  if(text("video")&&!/^https?:\/\//i.test(text("video")))return alert("يجب أن يبدأ رابط الفيديو بـ https أو http.");
  if(slug&&!slugify(slug))return alert("يجب أن يحتوي الرابط على حروف أو أرقام.");
  wait(true);alert("");
  try{
   const photos:string[]=[];
   for(const [i,entry] of media.entries()){
    if(entry.file&&!entry.uploaded){
     report("رفع الصورة "+(i+1)+" من "+media.length+"…");
     entry.uploaded=await upload(entry.file);
    }
    photos.push(entry.uploaded??entry.url);
   }
   const details:Details={
    slug:slugify(slug),short:text("short"),brand:text("brand"),subcategory:text("subcategory"),tags:tokens(text("tags")),
    gallery:photos.slice(1),video:text("video"),cost:parseNumber(cost),taxIncluded:data.has("taxIncluded"),
    sku:text("sku"),barcode:text("barcode"),threshold:number("threshold"),backorder:data.has("backorder"),
    options,variants:active.map(v=>({...v,sku:v.sku?.trim()})),
    weight:number("weight"),unit:text("unit")==="kg"?"kg":"g",length:number("length"),width:number("width"),height:number("height"),
    draft:text("status")==="draft",featured:data.has("featured"),metaTitle:text("metaTitle"),metaDescription:text("metaDescription")
   };
   const value:Product={id:p.id,name:text("name"),category:Number(text("child")||text("category")),price:Number(sale),old:number("old")??0,
    description:text("description"),shown:text("status")==="shown",recent:data.has("recent"),photo:photos[0],details};
   report("جارٍ حفظ المنتج…");
   const result=await request("admin",{type:"saveProduct",value,create,revision:store.revision,quantity:sum??parseNumber(qty)??null});
   if(!result.store?.products?.some((item:Product)=>item.id===p.id))throw Error("تعذّر تأكيد حفظ المنتج. يرجى تحديث الصفحة قبل إعادة المحاولة.");
   done(result);
  }catch(err){alert((err as Error).message)}finally{wait(false);report("")}
 }
 return <Modal title={mode==="duplicate"?"نسخ المنتج":create?"إضافة منتج":"تعديل المنتج"} close={()=>{if(!busy)close()}} size="product-drawer">
  <form onSubmit={submit} className="product-form">
   <fieldset disabled={busy} className="editor-fields">
    {mode==="duplicate"&&<p className="muted">تُحفظ النسخة كمسودة برمز جديد. يلزم إدخال الكميات قبل العرض.</p>}
    <section className="editor-box">
     <h3><FileText/>المعلومات الأساسية</h3>
     <div className="editor-pair">
      <label>اسم المنتج *<input name="name" dir="auto" required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="مثال، سلسلة لؤلؤ"/></label>
      <label>القسم الرئيسي *<Select name="category" required value={root} onChange={e=>{const id=Number(e.target.value);setRoot(id);if(automatic)regenerate(id)}}>
       {store.categories.filter(c=>c.parent==null).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
     </div>
     {children.length>0&&<label>القسم الفرعي<Select key={root} name="child" defaultValue={selected?.parent===root?p.category:""}>
      <option value="">القسم الرئيسي فقط</option>
      {children.map(c=><option key={c.id} value={c.id}>{c.name}{c.active===false?" · مخفي":""}</option>)}
     </Select></label>}
     <details className="editor-extra" open={Boolean(d.brand||d.short||d.slug||p.description)}>
      <summary>الوصف والرابط وبيانات إضافية <ChevronDown/></summary>
      <div className="editor-pair">
       <label>الرابط المخصص (Slug)<input dir="ltr" maxLength={120} value={slug} onChange={e=>setSlug(e.target.value)} placeholder={p.id}/></label>
       <label>وصف التصنيف الفرعي (اختياري)<input name="subcategory" defaultValue={d.subcategory} maxLength={80} list="subcategories"/></label>
       <datalist id="subcategories">{Array.from(new Set(store.products.map(item=>item.details?.subcategory).filter(Boolean))).map(name=><option key={name} value={name}/>)}</datalist>
       <label>الماركة<input name="brand" defaultValue={d.brand} maxLength={80}/></label>
       <label>الوسوم<input name="tags" defaultValue={d.tags?.join("، ")} placeholder="هدايا، فضة، صيف"/></label>
      </div>
      <small dir="ltr" className="slug-preview">/product/{slugify(slug)||p.id}</small>
      <label>وصف قصير<textarea name="short" rows={2} defaultValue={d.short} maxLength={280}/></label>
      <label>الوصف التفصيلي<textarea rows={4} maxLength={5000} name="description" defaultValue={p.description}/></label>
     </details>
    </section>
    <section className="editor-box">
     <h3><ImagePlus/>الصور والوسائط</h3>
     <div className="media-strip">
      {media.map((m,i)=><div key={m.url} className="media-item">
       <img src={m.url} alt={"صورة "+(i+1)}/>
       <button className="remove-photo" type="button" onClick={()=>update(media.filter((_,j)=>j!==i))} aria-label={"حذف الصورة "+(i+1)}><X size={15}/></button>
       <div><button type="button" disabled={!i} aria-label={"تقديم الصورة "+(i+1)} onClick={()=>move(i,i-1)}><ArrowRight size={15}/></button>
        <button type="button" onClick={()=>move(i,0)} aria-label={"تعيين الصورة "+(i+1)+" كرئيسية"}>{!i?"رئيسية":"تثبيت"}</button>
        <button type="button" disabled={i===media.length-1} aria-label={"تأخير الصورة "+(i+1)} onClick={()=>move(i,i+1)}><ArrowLeft size={15}/></button></div>
      </div>)}
      {media.length<13&&<label className="image-pick"><Camera size={24}/>{media.length?"إضافة صور":"صورة رئيسية *"}
       <input type="file" multiple accept="image/*" onChange={e=>{addImages(Array.from(e.target.files??[]));e.target.value=""}}/></label>}
     </div>
     <small>{media.length?"الصورة الأولى هي الغلاف. الأسهم لتغيير الترتيب و«تثبيت» لاختيار الغلاف.":"يمكن إضافة صورة رئيسية وحتى ١٢ صورة إضافية. الحد الأقصى ١٦ ميجابايت لكل صورة."}</small>
     <label>رابط فيديو<input type="url" dir="ltr" name="video" maxLength={900} placeholder="https://" defaultValue={d.video}/></label>
    </section>
    <section className="editor-box">
     <h3><Tags/>التسعير <small>بالجنيه المصري</small></h3>
     <div className="editor-three">
      <label>سعر البيع *<input type="number" name="price" dir="ltr" min="1" max="500000" required value={sale} onChange={e=>price(e.target.value)}/></label>
      <label>قبل الخصم<input name="old" type="number" dir="ltr" min="0" max="999999" defaultValue={p.old||""}/></label>
      <label>سعر التكلفة<input name="cost" type="number" dir="ltr" min="0" max="9999999" step=".01" value={cost} onChange={e=>setCost(e.target.value)}/></label>
     </div>
     {margin!==null&&<output className="margin-preview">الربح <bdi>{money(Number((Number(sale)-Number(cost)).toFixed(2)))}</bdi> · هامش الربح <bdi dir="ltr">{margin}%</bdi></output>}
     <label className="editor-check"><input type="checkbox" name="taxIncluded" defaultChecked={d.taxIncluded}/>السعر شامل الضريبة</label>
    </section>
    <section className="editor-box">
     <h3><Boxes/>المخزون</h3>
     <div className="editor-pair">
      <div className="id-field">
       <label>رمز SKU<input required name="sku" dir="ltr" maxLength={64} value={codes.sku} onChange={e=>changeSku(e.target.value)}/></label>
       <button type="button" aria-label="توليد جديد لرمز SKU" onClick={()=>regenerate()}><RefreshCw/>توليد جديد</button>
      </div>
      <div className="id-field">
       <label>الباركود / GTIN<input required name="barcode" dir="ltr" inputMode="numeric" maxLength={14} value={codes.barcode} onChange={e=>{setCodes({...codes,barcode:digits(e.target.value).replace(/[\s-]/g,"")});alert("")}}/></label>
       <button type="button" aria-label="توليد جديد للباركود" onClick={()=>newBarcode()}><RefreshCw/>توليد جديد</button>
       <button type="button" onClick={()=>preview(0)}><Barcode/>طباعة باركود</button>
      </div>
      {problem&&<p className="error code-error" role="alert">{problem}</p>}
      <small className="code-help">الباركود التلقائي للاستخدام داخل المتجر. يمكن إدخال GTIN جاهز بدلًا منه.</small>
      <label>الكمية المتوفرة<input type="number" dir="ltr" min="0" max="9999999" name="quantity" readOnly={sum!==undefined} value={sum??qty} onChange={e=>setQty(e.target.value)} placeholder="غير مسجّلة"/></label>
      <label>حد التنبيه<input name="threshold" type="number" dir="ltr" min="0" max="9999999" defaultValue={d.threshold} placeholder="5"/></label>
     </div>
     <small>{sum!==undefined?"الكمية محسوبة من مجموع كميات المتغيرات. ":""}الجرد يدوي. يمكن ترك الكمية فارغة إذا كانت غير معروفة.</small>
     <label className="editor-check"><input type="checkbox" name="backorder" defaultChecked={d.backorder}/>السماح بالبيع عند نفاد المخزون</label>
    </section>
    <section className="editor-box">
     <h3><Layers3/>المتغيرات</h3>
     {choices.map((choice,i)=><div className="variant-choice" key={i}>
      <label>الخيار<input placeholder="اللون" list="choice-names" value={choice.name} maxLength={32} onChange={e=>configure(choices.map((c,j)=>i===j?{...c,name:e.target.value}:c))}/></label>
      <label>القيم المفصولة بفاصلة<input placeholder="ذهبي، فضي" value={choice.content} onChange={e=>configure(choices.map((c,j)=>i===j?{...c,content:e.target.value}:c))}/></label>
      <button type="button" className="icon danger" aria-label={"حذف الخيار "+(i+1)} onClick={()=>configure(choices.filter((_,j)=>j!==i))}><Trash2 size={18}/></button>
     </div>)}
     <datalist id="choice-names">{["اللون","المقاس","الخامة"].map(name=><option key={name} value={name}/>)}</datalist>
     {choices.length<3&&<button className="add-choice" type="button" onClick={()=>configure([...choices,{name:"",content:""}])}><Plus size={16}/>إضافة خيار</button>}
     {!rows&&<p className="error">عدد التركيبات أكبر من ١٠٠. يرجى تقليل عدد القيم.</p>}
     {!!active.length&&<div className="variants-scroll"><table className="variants">
      <thead><tr><th>التركيبة</th><th>السعر</th><th>الكمية</th><th>SKU</th><th>الباركود</th><th>إجراءات</th></tr></thead>
      <tbody>{active.map((v,i)=>{
       const name=v.values.join(" / ");
       return <tr key={comboKey(v.values)}>
        <th scope="row"><bdi>{name}</bdi></th>
        <td data-field="السعر"><input type="number" aria-label={"سعر "+name} min="1" max="500000" placeholder={sale||"الأساسي"} dir="ltr" value={v.price??""} onChange={e=>variantChange(v.values,"price",e.target.value)}/></td>
        <td data-field="الكمية"><input type="number" aria-label={"كمية "+name} min="0" max="9999999" dir="ltr" value={v.quantity??""} onChange={e=>variantChange(v.values,"quantity",e.target.value)}/></td>
        <td data-field="SKU"><input required aria-label={"SKU "+name} maxLength={64} dir="ltr" value={v.sku??""} onChange={e=>variantChange(v.values,"sku",e.target.value)}/></td>
        <td data-field="الباركود"><input required aria-label={"باركود "+name} inputMode="numeric" maxLength={14} dir="ltr" value={v.barcode??""} onChange={e=>variantChange(v.values,"barcode",digits(e.target.value).replace(/[\s-]/g,""))}/></td>
        <td className="variant-tools"><button type="button" className="icon" title="توليد باركود جديد" aria-label={"توليد باركود "+name} onClick={()=>newBarcode(v)}><RefreshCw/></button>
         <button type="button" className="icon" title="طباعة باركود" aria-label={"طباعة باركود "+name} onClick={()=>preview(i+1)}><Printer/></button></td>
       </tr>
      })}</tbody>
     </table></div>}
    </section>
    <section className="editor-box">
     <h3><Truck/>الشحن والظهور</h3>
     <div className="editor-pair">
      <label>الوزن<span className="weight-entry"><input type="number" dir="ltr" name="weight" min="0" max="1000000" step="any" defaultValue={d.weight}/>
       <Select name="unit" aria-label="وحدة الوزن" defaultValue={d.unit??"g"}><option value="g">جم</option><option value="kg">كجم</option></Select></span></label>
      <label>حالة المنتج<Select name="status" defaultValue={statusOf(p)}><option value="shown">معروض</option><option value="draft">مسودة</option><option value="hidden">مخفي</option></Select></label>
     </div>
     <div className="editor-three">{dimension("length","الطول (سم)")}{dimension("width","العرض (سم)")}{dimension("height","الارتفاع (سم)")}</div>
     <label className="editor-check"><input type="checkbox" name="featured" defaultChecked={d.featured}/>منتج مميز</label>
     <label className="editor-check"><input type="checkbox" name="recent" defaultChecked={p.recent}/>إضافة إلى «وصل حديثًا»</label>
    </section>
    <section className="editor-box">
     <h3><Search/>محركات البحث (SEO)</h3>
     <label>عنوان الميتا<input name="metaTitle" defaultValue={d.metaTitle} maxLength={100}/></label>
     <label>وصف الميتا<textarea name="metaDescription" rows={3} defaultValue={d.metaDescription} maxLength={320}/></label>
    </section>
   </fieldset>
   <div className="editor-bottom">
    {issue&&<p className="error" role="alert">{issue}</p>}
    <div><button type="submit" disabled={busy} className="primary"><Save size={18}/>{busy?progress:"حفظ المنتج"}</button>
     <button className="secondary" type="button" onClick={close} disabled={busy}>إلغاء</button></div>
   </div>
  </form>
  {label!==null&&<BarcodeDialog draft items={labelItems({...p,name,price:Number(sale),details:{...parent,variants:active}})} start={label} close={()=>setLabel(null)}/>}
 </Modal>
}

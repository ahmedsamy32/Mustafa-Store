"use client";
import {useState} from "react";
import {Barcode,Copy,Grid2X2,Layers3,List,PackageOpen,Pencil,Plus,Search,Star,Trash2,X} from "lucide-react";
import {inCategory,normalize,request,type Product,type Store} from "@/lib/catalog";
import type {Inventory} from "@/lib/order-tools";
import {skuOf,statuses,statusOf,stocks,stockOf} from "@/lib/products";
import {Modal,Select} from "../ui";
import {BarcodeDialog,labelItems} from "./printing";
import ProductEditor from "./ProductEditor";
import "./products.css";

export type CatalogResult={store:Store;inventory:Inventory};
type Editor={product:Product;mode:"create"|"edit"|"duplicate"};
type Props=CatalogResult&{busy:boolean;updated:(result:CatalogResult,message:string)=>void};

export default function Products({store,inventory,busy,updated}:Props){
 const [labels,preview]=useState<Product|null>(null);
 const [editor,edit]=useState<Editor|null>(null);
 const [query,search]=useState(""),[category,choose]=useState(""),[state,filter]=useState(""),[stock,byStock]=useState("");
 const [grid,setGrid]=useState(false),[selected,select]=useState<string[]>([]);
 const [removing,remove]=useState<string[]>([]),[pending,wait]=useState(false),[error,fail]=useState("");
 const {products,categories,revision}=store;
 const names=new Map(categories.map(c=>[c.id,c.name]));
 const visible=products.filter(p=>{
  const d=p.details;
  const terms=[p.name,skuOf(p),names.get(p.category),d?.brand,d?.barcode,d?.subcategory,...d?.tags??[],...d?.variants?.flatMap(v=>[v.sku,v.barcode])??[]];
  return (!category||inCategory(categories,p.category,Number(category)))&&(!state||statusOf(p)===state)&&(!stock||stockOf(p,inventory[p.id])===stock)&&
   normalize(terms.join(" ")).includes(normalize(query));
 });
 const marked=visible.filter(p=>selected.includes(p.id)).map(p=>p.id);
 const all=visible.length>0&&marked.length===visible.length;
 const locked=pending||busy;
 function reset(){search("");choose("");filter("");byStock("");select([])}
 function create(){
  edit({mode:"create",product:{id:crypto.randomUUID(),name:"",description:"",photo:"",category:category?Number(category):categories[0].id,
   old:0,price:0,recent:true,shown:true}});
 }
 function duplicate(p:Product){
  const {sku,slug,barcode,...details}=p.details??{};
  edit({mode:"duplicate",product:{...p,id:crypto.randomUUID(),name:p.name.slice(0,70)+" (نسخة)",shown:false,
   details:{...details,draft:true,featured:false,variants:details.variants?.map(v=>({...v,id:crypto.randomUUID(),sku:"",barcode:"",quantity:undefined}))}}});
 }
 async function run(operation:"show"|"hide"|"archive",ids:string[]){
  if(locked||!ids.length)return;
  wait(true);fail("");
  try{
   const data=await request("admin",{type:"productAction",operation,ids,revision});
   updated(data,operation==="archive"?"تم حذف المنتجات المحددة من المتجر.":operation==="show"?"تم عرض المنتجات المحددة.":"تم إخفاء المنتجات المحددة.");
   select([]);remove([]);
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 function entry(p:Product){
  const count=inventory[p.id],availability=stockOf(p,count),checked=marked.includes(p.id);
  return <article key={p.id} className={"catalog-row"+(checked?" picked":"")}>
   <label className="mark-product"><input type="checkbox" aria-label={"تحديد "+p.name} checked={checked} onChange={()=>select(checked?marked.filter(k=>k!==p.id):[...marked,p.id])}/></label>
   <button className="catalog-photo" onClick={()=>edit({mode:"edit",product:p})} aria-label={"فتح "+p.name}><img loading="lazy" src={p.photo} alt=""/></button>
   <div className="product-identity"><strong><bdi>{p.name}</bdi>{p.details?.featured&&<Star size={14} fill="currentColor" aria-label="منتج مميز"/>}</strong>
    <small dir="ltr">SKU · {skuOf(p)}</small>
    {!!p.details?.variants?.length&&<small className="variant-count"><Layers3 size={13}/>{p.details.variants.length} متغيرات</small>}
   </div>
   <span className="catalog-category">{names.get(p.category)??"بدون قسم"}</span>
   <div className="catalog-price"><b><bdi dir="ltr">{p.price.toLocaleString("en-US")}</bdi> ج.م</b>
    {p.old>0&&<s><bdi dir="ltr">{p.old.toLocaleString("en-US")}</bdi> ج.م</s>}</div>
   <span className={"stock-pill stock-"+availability}><span dir="ltr">{count??"—"}</span>{stocks[availability]}</span>
   <div className="publish-control">
    <button type="button" className="publish-switch" role="switch" aria-label={(p.shown?"إخفاء ":"عرض ")+p.name} aria-checked={p.shown} disabled={locked} onClick={()=>run(p.shown?"hide":"show",[p.id])}><span/></button>
    <span>{statuses[statusOf(p)]}</span>
   </div>
   <div className="catalog-actions">
    <button className="icon" disabled={locked} title="تعديل" aria-label={"تعديل "+p.name} onClick={()=>edit({mode:"edit",product:p})}><Pencil/></button>
    <button className="icon" disabled={locked} title="نسخ المنتج" aria-label={"نسخ "+p.name} onClick={()=>duplicate(p)}><Copy/></button>
    <button className="icon" disabled={locked} title="طباعة باركود" aria-label={"طباعة باركود "+p.name} onClick={()=>preview(p)}><Barcode/></button>
    <button className="icon danger" disabled={locked} title="حذف" aria-label={"حذف "+p.name} onClick={()=>{fail("");remove([p.id])}}><Trash2/></button>
   </div>
  </article>
 }
 return <section className="manage-products" aria-label="إدارة المنتجات">
  <div className="catalog-top">
   <h3>المنتجات <span>({products.length})</span></h3>
   <div className="order-search"><Search size={18}/><input type="search" placeholder="بحث بالاسم أو القسم أو SKU أو الباركود" aria-label="البحث في المنتجات" value={query}
    onChange={e=>{select([]);search(e.target.value)}}/>{query&&<button aria-label="مسح البحث" onClick={()=>{select([]);search("")}}><X size={16}/></button>}</div>
   <button className="primary" disabled={locked||!categories.length} onClick={create}><Plus size={18}/>إضافة منتج</button>
  </div>
  {!categories.length&&<p className="muted">يلزم إضافة قسم من تبويب الأقسام أولًا.</p>}
  <div className="catalog-filters">
   <Select aria-label="تصفية حسب القسم" value={category} onChange={e=>{select([]);choose(e.target.value)}}><option value="">كل الأقسام</option>
    {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select>
   <Select aria-label="حالة العرض" value={state} onChange={e=>{select([]);filter(e.target.value)}}><option value="">كل حالات العرض</option>
    {Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
   <Select aria-label="حالة المخزون" value={stock} onChange={e=>{select([]);byStock(e.target.value)}}><option value="">كل المخزون</option>
    {Object.entries(stocks).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
   {(category||stock||state||query)&&<button className="reset-products" onClick={reset}>مسح الفلاتر</button>}
   <div className="view-switch">
    <button aria-label="عرض الجدول" aria-pressed={!grid} onClick={()=>setGrid(false)}><List size={20}/></button>
    <button aria-label="عرض الشبكة" aria-pressed={grid} onClick={()=>setGrid(true)}><Grid2X2 size={19}/></button>
   </div>
  </div>
  {error&&!removing.length&&<p className="error" role="alert">{error}</p>}
  <div className="catalog-selection">
   <label><input type="checkbox" aria-label="تحديد الكل" ref={el=>{if(el)el.indeterminate=!all&&marked.length>0}} disabled={!visible.length} checked={all}
    onChange={()=>select(all?[]:visible.map(p=>p.id))}/>{marked.length?"المحدد ("+marked.length+")":"تحديد الكل ("+visible.length+")"}</label>
   {marked.length>0&&<>
    <button disabled={locked} onClick={()=>run("show",marked)}>عرض المحدد</button>
    <button disabled={locked} onClick={()=>run("hide",marked)}>إخفاء المحدد</button>
    <button className="danger" disabled={locked} onClick={()=>{fail("");remove(marked)}}>حذف المحدد</button>
   </>}
  </div>
  {visible.length?<div className={grid?"catalog-cards":"catalog-table"}>
   {!grid&&<div className="catalog-header" aria-hidden="true"><span>المنتج</span><span>القسم</span><span>السعر</span><span>المخزون</span><span>العرض</span><span>الإجراءات</span></div>}
   {visible.map(entry)}
  </div>:<div className="empty"><PackageOpen className="stamp"/><h3>{products.length?"لا توجد منتجات مطابقة":"لا توجد منتجات حتى الآن"}</h3>
   {products.length>0&&<button className="text-button" onClick={reset}>مسح البحث والفلاتر</button>}</div>}
  {labels&&<BarcodeDialog items={labelItems(labels)} close={()=>preview(null)}/>}
  {editor&&<ProductEditor key={editor.product.id} {...editor} store={store} quantity={inventory[editor.product.id]} close={()=>edit(null)}
    done={data=>{reset();edit(null);fail("");updated(data,"تم حفظ المنتج.")}}/>}
  {removing.length>0&&<Modal title="تأكيد الحذف" size="center" close={()=>{if(!pending)remove([])}}>
   <div className="pad">
    <p>{removing.length===1?"حذف «"+products.find(p=>p.id===removing[0])?.name+"»؟":"حذف المنتجات المحددة ("+removing.length+")؟"}</p>
    <p className="muted">سيتم أرشفة المنتجات وإزالتها من المتجر والقائمة. ستظل الطلبات السابقة محفوظة.</p>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="pair"><button disabled={pending} className="primary" onClick={()=>run("archive",removing)}>تأكيد الحذف</button>
     <button className="text-button" disabled={pending} onClick={()=>{remove([]);fail("")}}>إلغاء</button></div>
   </div>
  </Modal>}
 </section>
}

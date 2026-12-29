"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowDown,ArrowUp,Check,ExternalLink,ImagePlus,Info,LayoutGrid,Pencil,Plus,Search,Star,Trash2,X} from "lucide-react";
import {categoryImageAllowed,categoryPath,inCategory,normalize,request,type Category,type Store} from "@/lib/catalog";
import {slugify} from "@/lib/products";
import {Modal,Select} from "../ui";
import {upload} from "./upload-image";
import "./categories.css";

type Action={type:"add"}|{type:"edit"|"delete"|"preview";item:Category};
type Props={store:Store;disabled:boolean;pending:(busy:boolean)=>void;done:(result:Pick<Store,"categories"|"revision">)=>void};
type Save=(data:object,message:string,file?:File)=>Promise<void>;
const filters={all:"الكل",visible:"ظاهر",hidden:"مخفي"};
function productCount(n:number){
 return n+(n>=3&&n<=10?" منتجات":" منتج");
}
function Switch({label,active,disabled,toggle}:{label:string;active:boolean;disabled?:boolean;toggle:()=>void}){
 return <button type="button" className="ct-switch" role="switch" aria-checked={active} aria-label={label} disabled={disabled} onClick={toggle}><span/></button>;
}
function Artwork({name,src,preview=false}:{name:string;src?:string;preview?:boolean}){
 const [failed,setFailed]=useState("");
 const valid=src&&(categoryImageAllowed(src)||(preview&&src.startsWith("blob:")));
 return <span className="ct-art" aria-hidden="true">
  {valid&&failed!==src?<img src={src} alt="" referrerPolicy="no-referrer" loading={preview?"eager":"lazy"} onError={()=>setFailed(src)}/>:
   name.trim()?Array.from(name.trim())[0].toUpperCase():<LayoutGrid size={23}/>}
 </span>;
}

function CategoryEditor({item,categories,busy,issue,close,save}:{
 item?:Category;categories:Category[];busy:boolean;issue:string;close:()=>void;save:Save;
}){
 const [name,rename]=useState(item?.name??""),[manual,setManual]=useState<string|null>(item?.slug??null);
 const [shown,show]=useState(item?.active!==false),[featured,feature]=useState(!!item?.featured);
 const [image,link]=useState(item?.image??""),[file,select]=useState<File>(),[preview,view]=useState("");
 const [warning,warn]=useState("");
 const picker=useRef<HTMLInputElement>(null);
 const slug=manual??slugify(name);
 const hasChildren=!!item&&categories.some(c=>c.parent===item.id);
 const nextSort=Math.min(999999,1+categories.reduce((n,c)=>Math.max(n,c.sort??c.id),-1));
 useEffect(()=>{
  if(!file){view("");return}
  const url=URL.createObjectURL(file);
  view(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 function chooseFile(next?:File){
  if(!next)return;
  if(!next.type.startsWith("image/")||next.size>16000000)return warn("يرجى اختيار صورة بحجم أقل من ١٦ ميجابايت.");
  warn("");link("");select(next);
 }
 function changeURL(url:string){
  select(undefined);link(url.trim());warn("");
 }
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  if(image&&!categoryImageAllowed(image))return warn("يرجى إدخال رابط صورة يبدأ بـ https:// أو رفع صورة من الجهاز.");
  if(slug.trim()&&!slugify(slug))return warn("يجب أن يحتوي رابط القسم على أحرف أو أرقام.");
  warn("");
  await save({type:"category",id:item?.id,name,slug:slugify(slug||name),
   parent:fields.get("parent")?Number(fields.get("parent")):null,sort:Number(fields.get("sort")),
   image,description:fields.get("description"),active:shown,featured},
   item?"تم حفظ التعديلات.":"تمت إضافة القسم.",file);
 }
 return <Modal size="center ct-editor" title={item?"تعديل القسم":"إضافة قسم"} close={close}>
  <form onSubmit={submit}>
   <fieldset disabled={busy} className="ct-fields">
    <div className="ct-two">
     <label>اسم القسم *<input name="name" autoComplete="off" dir="auto" required maxLength={48} value={name} onChange={e=>rename(e.target.value)} placeholder="مثال، خواتم فضة"/></label>
     <div className="ct-slug">
      <label>الرابط المخصص (Slug)<input name="slug" dir="ltr" autoComplete="off" maxLength={96} value={slug} onChange={e=>setManual(e.target.value)} placeholder="silver-rings"/></label>
      <button className="text-button" type="button" onClick={()=>setManual(null)}>توليد من الاسم</button>
     </div>
     <label>القسم الأب<Select name="parent" defaultValue={item?.parent??""} disabled={hasChildren}>
      <option value="">قسم رئيسي</option>
      {categories.filter(c=>c.parent==null&&c.id!==item?.id).map(c=><option key={c.id} value={c.id}>{c.name}{c.active===false?" (مخفي)":""}</option>)}
     </Select></label>
     <label>ترتيب الظهور<input type="number" name="sort" inputMode="numeric" min={0} max={999999} defaultValue={item?.sort??nextSort} required/></label>
    </div>
    <div className="ct-picture">
     <Artwork name={name} src={file?preview:image} preview/>
     <div>
      <div className="ct-pick">
       <input type="file" ref={picker} hidden accept="image/*" aria-label="ملف صورة القسم" onChange={e=>{chooseFile(e.target.files?.[0]);e.target.value=""}}/>
       <button type="button" onClick={()=>picker.current?.click()}><ImagePlus size={17}/>{file||image?"تغيير الصورة":"رفع صورة القسم"}</button>
       {(file||image)&&<button type="button" onClick={()=>changeURL("")} aria-label="إزالة الصورة"><Trash2 size={15}/>إزالة</button>}
      </div>
      {file?<small dir="auto">{file.name}</small>:<input type="text" name="image" dir="ltr" inputMode="url" aria-label="رابط صورة القسم" placeholder="أو رابط صورة HTTPS" value={image} maxLength={2048} onChange={e=>changeURL(e.target.value)}/>}
     </div>
    </div>
    <label>وصف مختصر (اختياري)<textarea name="description" rows={2} maxLength={350} defaultValue={item?.description} placeholder="وصف يظهر أعلى صفحة القسم"/></label>
    <div className="ct-options">
     <div><Switch label="ظاهر في المتجر" active={shown} toggle={()=>show(!shown)}/>ظاهر في المتجر</div>
     <div><Switch label="قسم مميز في الصفحة الرئيسية" active={featured} toggle={()=>feature(!featured)}/>قسم مميز في الصفحة الرئيسية</div>
    </div>
    {featured&&<small>عند تمييز أي قسم ظاهر، تعرض الصفحة الرئيسية الأقسام المميزة فقط. تظل بقية الأقسام متاحة في القائمة.</small>}
    {hasChildren&&!shown&&<small>إخفاء القسم يخفي فروعه أيضًا. يُعاد إظهار كل فرع من إعداداته.</small>}
   </fieldset>
   <div className="ct-save">
    {(warning||issue)&&<p className="error" role="alert">{warning||issue}</p>}
    <button className="primary" disabled={busy}><Check size={17}/>{busy?"جارٍ الحفظ…":"حفظ القسم"}</button>
    <button className="secondary" type="button" disabled={busy} onClick={close}>إلغاء</button>
   </div>
  </form>
 </Modal>;
}

export default function Categories({store,disabled,pending,done}:Props){
 const {products,categories,revision}=store;
 const [query,search]=useState(""),[filter,choose]=useState<keyof typeof filters>("all");
 const [action,setAction]=useState<Action|null>(null);
 const [issue,fail]=useState(""),[notice,notify]=useState("");
 const names=new Map(categories.map(c=>[c.id,c.name]));
 const parents=new Map(categories.map(c=>[c.id,c.parent]));
 const counts=new Map<number,number>();
 for(const product of products){
  counts.set(product.category,(counts.get(product.category)??0)+1);
  const parent=parents.get(product.category);
  if(parent!=null)counts.set(parent,(counts.get(parent)??0)+1);
 }
 const term=normalize(query);
 const results=categories.filter(c=>normalize(c.name).includes(term)&&(filter==="all"||(filter==="visible")===(c.active!==false)));
 function change(next:Action|null){
  if(!disabled){fail("");notify("");setAction(next)}
 }
 const save:Save=async(data,message,file)=>{
  if(disabled)return;
  pending(true);fail("");notify("");
  try{
   const image=file?await upload(file):undefined;
   const result=await request("admin",{...data,...(image?{image}:{}),revision});
   done({categories:result.categories,revision:result.revision});
   if(action?.type==="add"){search("");choose("all")}
   setAction(null);notify(message);
  }catch(e){fail((e as Error).message)}finally{pending(false)}
 };
 function move(c:Category,other:Category){
  return save({type:"moveCategory",id:c.id,target:other.id},"تم تحديث الترتيب.");
 }
 const clear=()=>{search("");choose("all");notify("")};
 return <section className="ct-panel" aria-label="إدارة الأقسام">
  <div className="ct-tools">
   <h3>الأقسام <span dir="ltr">({categories.length})</span></h3>
   <div className="ct-search">
    <Search size={18}/><input type="search" value={query} aria-label="البحث في الأقسام" placeholder="بحث باسم القسم" onChange={e=>{search(e.target.value);notify("")}}/>
    {query&&<button type="button" onClick={()=>search("")} aria-label="مسح البحث"><X size={16}/></button>}
   </div>
   <div className="ct-filters" role="group" aria-label="حالة ظهور القسم">
    {(Object.keys(filters) as (keyof typeof filters)[]).map(key=><button key={key} aria-pressed={filter===key} onClick={()=>{choose(key);notify("")}}>{filters[key]}</button>)}
   </div>
   <button className="primary" disabled={disabled} onClick={()=>change({type:"add"})}><Plus size={17}/>إضافة قسم</button>
  </div>
  <div className="ct-note"><Info size={15}/><span>اسم القسم يفتح صفحته. يلزم نقل المنتجات والفروع قبل الحذف.</span>
   {notice&&<span role="status"><Check size={14}/>{notice}</span>}
  </div>
  {issue&&!action&&<p className="error" role="alert">{issue}</p>}
  {results.length?<div className="ct-list" aria-busy={disabled}>
   <div className="ct-columns ct-labels" aria-hidden="true"><span>القسم</span><span>عدد المنتجات</span><span>ترتيب الظهور</span><span>الظهور</span><span>الإجراءات</span></div>
   {results.map((c,i)=>{
    const count=counts.get(c.id)??0,shown=c.active!==false;
    const children=categories.some(child=>child.parent===c.id);
    const reason=children?"يلزم نقل الأقسام الفرعية قبل الحذف":count?"يلزم نقل منتجات القسم، بما فيها المخفية، قبل الحذف":"";
    const parent=c.parent==null?undefined:names.get(c.parent);
    return <article className="ct-columns ct-row" key={c.id} aria-label={c.name}>
     <div className="ct-name">
      <Artwork name={c.name} src={c.image}/>
      <div>
       <div className="ct-title">
        {shown?<a href={categoryPath(c.id,c.slug)} target="_blank" rel="noopener noreferrer"><bdi>{c.name}</bdi><ExternalLink size={12}/></a>:
         <button title="معاينة القسم المخفي" onClick={()=>change({type:"preview",item:c})}>{c.name}</button>}
        {c.featured&&<span title="قسم مميز" aria-label="قسم مميز"><Star size={14} fill="currentColor"/></span>}
       </div>
       <div className="ct-detail"><span dir="ltr">{c.slug??c.id}</span>{parent&&<small>ضمن {parent}</small>}</div>
      </div>
     </div>
     <div className="ct-qty"><span className={count?"":"zero"} aria-label={"عدد المنتجات "+count}>{productCount(count)}</span></div>
     <div className="ct-sort">
      <button disabled={disabled||i===0} title="أعلى" aria-label={"نقل "+c.name+" لأعلى"} onClick={()=>move(c,results[i-1])}><ArrowUp size={16}/></button>
      <bdi dir="ltr">{c.sort??c.id}</bdi>
      <button disabled={disabled||i===results.length-1} title="أسفل" aria-label={"نقل "+c.name+" لأسفل"} onClick={()=>move(c,results[i+1])}><ArrowDown size={16}/></button>
     </div>
     <div className="ct-show"><Switch active={shown} label={"ظهور "+c.name} disabled={disabled}
      toggle={()=>save({type:"category",name:c.name,id:c.id,active:!shown},shown?children?"تم إخفاء القسم وفروعه.":"تم إخفاء القسم.":"تم إظهار القسم.")}/>
      <span>{shown?"ظاهر":"مخفي"}</span>
     </div>
     <div className="ct-actions">
      <button title="تعديل القسم" disabled={disabled} aria-label={"تعديل "+c.name} onClick={()=>change({type:"edit",item:c})}><Pencil size={17}/></button>
      <span title={reason||"حذف القسم"}><button disabled={disabled||!!reason} aria-label={"حذف "+c.name} onClick={()=>change({type:"delete",item:c})}><Trash2 size={17}/></button></span>
     </div>
    </article>;
   })}
  </div>:<div className="empty"><LayoutGrid className="stamp"/><h3>{categories.length?"لا توجد أقسام مطابقة":"يمكن البدء بإضافة قسم لتنظيم المنتجات"}</h3>
   {!!categories.length&&<button className="text-button" onClick={clear}>مسح البحث والفلاتر</button>}</div>}
  {action&&(action.type==="edit"||action.type==="add")&&<CategoryEditor item={action.type==="edit"?action.item:undefined} categories={categories} busy={disabled} issue={issue} close={()=>change(null)} save={save}/>}
  {action?.type==="delete"&&<Modal size="center" title="حذف القسم" close={()=>change(null)}>
   <div className="pad"><p>تأكيد حذف قسم «{action.item.name}»؟ ستختفي صفحته وروابطه من المتجر.</p>
    {issue&&<p role="alert" className="error">{issue}</p>}
    <div className="pair"><button className="primary" disabled={disabled} onClick={()=>save({type:"deleteCategory",id:action.item.id},"تم حذف القسم.")}>تأكيد الحذف</button>
    <button className="text-button" disabled={disabled} onClick={()=>change(null)}>إلغاء</button></div>
   </div>
  </Modal>}
  {action?.type==="preview"&&<Modal title={action.item.name} size="center" close={()=>change(null)}>
   <div className="pad"><p className="muted">معاينة خاصة للإدارة. هذا القسم مخفي في المتجر.</p>
    <p>{action.item.description}</p>
    {products.filter(p=>inCategory(categories,p.category,action.item.id)).map(p=><div key={p.id} className="ct-name"><Artwork src={p.photo} name={p.name}/>{p.name}</div>)}
    <button className="text-button" onClick={()=>change({type:"edit",item:action.item})}>تعديل القسم</button>
   </div>
  </Modal>}
 </section>;
}

"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {clearLegacyCustomerData,OrderTracking,useLatestOrder,useWishlist,WishlistLogin} from "./customer-store";
import {CustomerAccount,useCustomer} from "./CustomerAccount";
import {LayoutGrid,UserRound,Search,Heart,ShoppingBag,ChevronDown,Menu,Trash2,Check,Truck,Package,MessageCircle,Plus,X} from "lucide-react";
import {categoryCovers,categoryPath,inCategory,initial,governorates,hasRegions,networkKeys,networks,shippingFree,methods,money,normalize,numberOf,payments,request,type Product,type Store} from "@/lib/catalog";
import {Brand,Modal,Price,Quantity,Select,Summary} from "./ui";
import {slugOf,variantItem} from "@/lib/products";
import {Checkout,type Receipt} from "./checkout";

const slides=[
 {image:"hero",title:"أناقتكِ في التفاصيل",subtitle:"اكتشفي إكسسوارات تكمّل إطلالتكِ كل يوم",cta:"تسوّقي الآن",term:""},
 {image:"feature-0",title:"نعومة اللؤلؤ",subtitle:"سلاسل وأقراط بلمسة لؤلؤية رقيقة",cta:"اكتشفي التشكيلة",term:"لؤلؤ"},
 {image:"feature-1",title:"خواتم بطابعكِ",subtitle:"اختاري بين الخطوط الجريئة والتصاميم الناعمة",cta:"تسوّقي الخواتم",term:"خاتم"}
];
export type View="home"|"all"|"new"|"sale"|"account";
type Panel="menu"|"search"|"likes"|"detail"|"bag"|"checkout"|"success"|"status"|"help"|"";
const navigation:[View,string][]=[["home","الرئيسية"],["all","كل المنتجات"],["new","وصل حديثًا"],["sale","العروض"]];
const viewPath=(v:View)=>v==="account"?"/account":v==="home"?"/":v==="all"?"/products":"/products?view="+v;
const titleOf=(v:View)=>v==="account"?"حسابي":navigation.find(n=>n[0]===v)?.[1]||"";
type Cart=Record<string,number>;
function loadCart():Cart{try{return JSON.parse(localStorage.getItem("luna-bag")??"{}")??{}}catch{return {}}}
function saveCart(cart:Cart){try{localStorage.setItem("luna-bag",JSON.stringify(cart))}catch{}}
function CategoryCover({name,sources}:{name:string;sources:string[]}){
 const [failed,markFailed]=useState<string[]>([]);
 const src=sources.find(url=>!failed.includes(url));
 function skip(){
  if(src)markFailed(current=>current.includes(src)?current:[...current,src]);
 }
 return <span className="category-art" aria-hidden="true">
  {src?<img key={src} src={src} referrerPolicy="no-referrer" alt="" onError={skip}
   ref={node=>{if(node?.complete&&!node.naturalWidth)skip()}}/>:Array.from(name.trim())[0]}
 </span>;
}

export default function Storefront({start,view,categoryId,term="",productId}:{start:Store|null;view:View;categoryId?:number;term?:string;productId?:string}){
 const [shop,setShop]=useState<Store>(start??initial),[loaded,ready]=useState(Boolean(start)),[offline,fail]=useState(false);
 const [cart,setCart]=useState<Cart>({});
 const [panel,open]=useState<Panel>(""),[dropdown,drop]=useState(false);
 const {customer,change,restoring,unavailable,reload}=useCustomer();
 const [resumeCheckout,resume]=useState(false);
 const expire=useCallback(()=>change(null),[change]);
 const wishlist=useWishlist(customer?.phone,expire);
 const [purchase,remember]=useState<(Receipt&{owner:string})|null>(null);
 const receipt=customer&&purchase?.owner===customer.phone?purchase:null;
 const last=useLatestOrder(customer?.phone,receipt?.id,expire);
 const [tracking,selectOrder]=useState<{owner:string;id:string}|null>(null);
 const trackingId=customer&&tracking?.owner===customer.phone?tracking.id:null;
 function showTracking(id:string){
  if(!customer)return;
  selectOrder({owner:customer.phone,id});open("status");
 }
 useEffect(()=>{
  remember(null);selectOrder(null);
  open(current=>current==="status"||current==="success"?"":current);
 },[customer?.phone]);
 const [sort,sortBy]=useState("default"),[query,search]=useState("");
 const [slide,move]=useState(0),[detail,select]=useState<Product|null>(null),[howMany,amount]=useState(1);
 const menu=useRef<HTMLDivElement>(null),touch=useRef(0);
 const {settings:s,products,categories}=shop;
 const paused=s.ordersOpen===false||s.disabledRegions?.length===governorates.length;
 const names=new Map(categories.map(c=>[c.id,c.name]));
 const currentCategory=categories.find(c=>c.id===categoryId);
 const category=currentCategory?.name;
 const activeFilter=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{
  const selected=activeFilter.current;
  const strip=selected?.parentElement;
  if(!selected||!strip)return;
  const showSelected=()=>{
   const bounds=strip.getBoundingClientRect(),item=selected.getBoundingClientRect();
   if(item.left<bounds.left||item.right>bounds.right)
    strip.scrollLeft+=item.left-bounds.left+(item.width-bounds.width)/2;
  };
  showSelected();
  const observer=new ResizeObserver(showSelected);
  observer.observe(strip);
  return ()=>observer.disconnect();
 },[currentCategory]);
 const featured=categories.filter(c=>c.featured);
 const homeCategories=featured.length?featured:categories;
 const covers=useMemo(()=>categoryCovers(categories,products),[categories,products]);
 function cover(c:Store["categories"][number]){
  const sources=covers.get(c.id)??[];
  // Account and individual product pages only allow local artwork.
  const allowed=view==="account"||productId?sources.filter(url=>url.startsWith("/")):sources;
  return <CategoryCover name={c.name} sources={allowed}/>;
 }
 function categoryLink(c:Store["categories"][number]){
  return <a className="category-link" key={c.id} href={categoryPath(c.id,c.slug)}>{cover(c)}{c.name}</a>;
 }
 const heading=term?"نتائج البحث عن «"+term+"»":categoryId!==undefined?(category??(loaded?"القسم غير موجود":"جارٍ تحميل القسم…")):view==="home"?"مختارات لكِ":titleOf(view);
 const current=slides[slide];
 const single=products.find(p=>p.id===productId);
 const [photoIndex,choosePhoto]=useState(0),[choice,chooseVariant]=useState("");
 const items=products.flatMap(p=>p.details?.variants?.length?p.details.variants.map(v=>variantItem(p,v)):[p]).filter(p=>cart[p.id]>0);
 const lines=items.map(p=>({id:p.id,name:p.name,photo:p.photo,price:p.price,count:cart[p.id]}));
 const count=lines.reduce((a,p)=>a+p.count,0);
 const subtotal=lines.reduce((a,p)=>a+p.count*p.price,0);
 const updateCart=useCallback((next:Cart)=>{setCart(next);saveCart(next)},[]);
 const paid=useCallback((items:{id:string;count:number}[])=>{
  const current=loadCart();
  if(items.length===Object.keys(current).length&&items.every(item=>current[item.id]===item.count))updateCart({});
 },[updateCart]);
 function refresh(){
  fail(false);
  request("shop").then(data=>{setShop(data);ready(true)}).catch(()=>fail(true));
 }
 useEffect(()=>{
  if(!start)refresh();
  function restore(){
   clearLegacyCustomerData();
   setCart(loadCart());
  }
  restore();
  window.addEventListener("pageshow",restore);
  const params=new URLSearchParams(location.search);
  if(view==="account"&&params.get("checkout")==="1")resume(true);
  const outside=(e:MouseEvent)=>{if(!menu.current?.contains(e.target as Node))drop(false)};
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")drop(false)};
  document.addEventListener("click",outside);document.addEventListener("keydown",key);
  return ()=>{window.removeEventListener("pageshow",restore);document.removeEventListener("click",outside);document.removeEventListener("keydown",key)}
 },[]);
 useEffect(()=>{
  if(!resumeCheckout||!customer||!loaded)return;
  history.replaceState(history.state,"","/account");
  resume(false);
  if(count>0)open(paused?"bag":"checkout");
 },[resumeCheckout,customer,loaded,count,paused]);
 useEffect(()=>{
  if(productId)return;
  document.title=view==="home"?s.name+" | متجر الإكسسوارات":heading+" | "+s.name;
 },[view,heading,s.name,productId]);
 useEffect(()=>{
  if(restoring)return;
  const url=new URL(location.href);
  const id=url.searchParams.get("receipt");
  if(id===null)return;
  url.searchParams.delete("receipt");
  history.replaceState(history.state,"",url.pathname+url.search+url.hash);
  if(customer&&/^[a-f0-9-]{36}$/i.test(id))showTracking(id);
 },[restoring,customer]);
 function setQty(id:string,n:number){const copy={...cart};if(n<=0)delete copy[id];else copy[id]=Math.min(n,20);updateCart(copy)}
 function add(p:Product,n=1){if(p.details?.variants?.length||p.details?.soldOut)return detailOf(p);setQty(p.id,(cart[p.id]||0)+n);open("bag")}
 function toggle(id:string){
  if(!customer||wishlist.error){open("likes");return}
  void wishlist.toggle(id);
 }
 function go(next:View,q=""){
  window.location.assign(q?"/products?q="+encodeURIComponent(q):viewPath(next));
 }
 function detailOf(p:Product){
  const [base,id]=p.id.split("~");
  select(products.find(x=>x.id===base)??p);amount(1);choosePhoto(0);chooseVariant(id??"");open("detail")
 }
 function found(p:Product,q:string){return normalize([p.name,p.description,p.details?.short,p.details?.brand,p.details?.subcategory,...p.details?.tags??[],names.get(p.category)].join(" ")).includes(normalize(q))}
 const results=products.filter(p=>(view!=="new"||p.recent)&&(view!=="sale"||p.old>p.price)&&(categoryId===undefined||inCategory(categories,p.category,categoryId))&&(!term||found(p,term)));
 if(view==="home")results.sort((a,b)=>Number(!!b.details?.featured)-Number(!!a.details?.featured));
 if(sort!=="default")results.sort((a,b)=>sort==="asc"?a.price-b.price:b.price-a.price);
 const nav=<>{navigation.map(([v,label],index)=><div className="nav-group" key={v}>
 <a className={v===view&&categoryId===undefined?"active":""} href={viewPath(v)}>{label}</a>
 {index===1&&categories.length>0&&<div className="drop" ref={menu}>
 <button className={categoryId!==undefined?"active":""} aria-expanded={dropdown} onClick={()=>drop(!dropdown)}>الأقسام <ChevronDown size={15}/></button>
 {dropdown&&<div className="dropdown">{categories.map(categoryLink)}</div>}
 </div>}</div>)}</>;
 function fav(p:Product){
  const liked=wishlist.ids.includes(p.id);
  return <button className={"icon fav "+(liked?"liked":"")} aria-pressed={liked} disabled={wishlist.busy||wishlist.loading} aria-label={(liked?"إزالة من المفضلة ":"إضافة للمفضلة ")+p.name} onClick={()=>toggle(p.id)}><Heart fill={liked?"currentColor":"none"} size={21}/></button>
 }
 function small(p:Product,bag=false){
  return <div className="row" key={p.id}>
  <button onClick={()=>detailOf(p)}><img src={p.photo} alt={p.name}/></button>
  <div className="row-info"><button onClick={()=>detailOf(p)}>{p.name}</button>
  <b>{money(p.price*(bag?cart[p.id]:1))}</b>
  {bag&&<Quantity value={cart[p.id]} change={n=>setQty(p.id,n)}/>}</div>
  {bag?<button className="icon" aria-label={"حذف "+p.name} onClick={()=>setQty(p.id,0)}><Trash2 size={19}/></button>:<>{fav(p)}<button className="mini" aria-label={"إضافة للسلة "+p.name} onClick={()=>add(p)}><Plus size={20}/></button></>}
  </div>
 }
 const productContent=(detail:Product,inline=false)=>{
  const d=detail.details??{},variants=d.variants??[],photos=[detail.photo,...d.gallery??[]];
  const variant=variants.find(v=>v.id===choice);
  const item=variant?variantItem(detail,variant):detail;
  const sold=item.details?.soldOut,full=(cart[item.id]||0)+howMany>20;
  const missing=variants.length>0&&!variant;
  return <div className="detail-content">
   <div className="shop-gallery"><img src={photos[photoIndex]??detail.photo} alt={detail.name}/>
    {photos.length>1&&<div>{photos.map((src,i)=><button type="button" key={src} aria-pressed={photoIndex===i} aria-label={"عرض الصورة "+(i+1)} onClick={()=>choosePhoto(i)}><img src={src} alt=""/></button>)}</div>}
   </div>
   <div><a className="all-link" href={categoryPath(detail.category,categories.find(c=>c.id===detail.category)?.slug)}>{names.get(detail.category)}</a>
    {d.subcategory&&<span className="muted"> / {d.subcategory}</span>}
    {inline?<h1>{detail.name}</h1>:<h2>{detail.name}</h2>}
    {d.brand&&<small>{d.brand}</small>}
    <Price p={item}/>{d.taxIncluded&&<small>شامل الضريبة</small>}
    {d.short&&<p>{d.short}</p>}
    <p className="shop-description">{detail.description}</p>
    {d.video&&<a className="all-link" href={d.video} target="_blank" rel="noopener noreferrer">مشاهدة الفيديو</a>}
    {variants.length>0&&<label className="shop-options">{d.options?.map(o=>o.name).join(" / ")}
     <Select value={variant?.id??""} onChange={e=>{chooseVariant(e.target.value);amount(1)}}>
      <option value="">اختاري من الخيارات</option>
      {variants.map(v=><option key={v.id} value={v.id} disabled={v.soldOut}>{v.values.join(" / ")} · {money(v.price??detail.price)}{v.soldOut?" · نفد":""}</option>)}
     </Select>
    </label>}
    <div className="pair"><Quantity value={howMany} change={amount}/>{fav(detail)}</div>
    <button className="primary wide" disabled={full||missing||sold} onClick={()=>add(item,howMany)}><ShoppingBag size={20}/>{sold?"نفد المخزون":"أضيفي للسلة"}</button>
    {full&&<p>الحد الأقصى ٢٠ قطعة من المنتج.</p>}
    {!inline&&<a className="text-button product-permalink" href={"/product/"+encodeURIComponent(slugOf(detail))}>صفحة المنتج</a>}
   </div>
  </div>
 };
 const bagButton=<button className="icon bag-btn" aria-label={"سلة التسوق، "+count} onClick={()=>open("bag")}><ShoppingBag/><span className="badge">{count}</span></button>;
 const searchButton=<button className="icon" aria-label="بحث" onClick={()=>{search("");open("search")}}><Search/></button>;
 const empty=(label:string)=><div className="empty"><p>{label}</p><button className="primary" onClick={()=>go("all")}>تسوّقي الآن</button></div>;
 const head:Record<Panel,string>={"":"","menu":"القائمة",search:"البحث",likes:"المفضلة",detail:"تفاصيل المنتج",bag:"سلة التسوق",checkout:"إتمام الطلب",success:"تفاصيل الطلب",status:"متابعة الطلب",help:"الشحن والدفع"};
 const saved=products.filter(p=>p.shown&&wishlist.ids.includes(p.id));
 const matches=products.filter(p=>found(p,query)).slice(0,6);
 return <>
 <header><div className="wrap top">
 <div className="mobile-tools"><button className="icon" aria-label="القائمة" onClick={()=>open("menu")}><Menu/></button>{searchButton}</div>
 <a className="logo" aria-label="الصفحة الرئيسية" href="/"><Brand name={s.name} logo={s.logo}/></a>
 <nav>{nav}</nav>
 <div className="tools">{bagButton}<button className="icon" aria-label="المفضلة" onClick={()=>open("likes")}><Heart/>{saved.length>0&&<span className="badge">{saved.length}</span>}</button>
 <a href="/account" aria-current={view==="account"?"page":undefined} className={"icon customer-entry"+(customer?" signed-in":"")} aria-label={customer?"حسابي":"تسجيل دخول العميل"} title={customer?"حسابي":"تسجيل الدخول أو إنشاء حساب"}><UserRound/></a>{searchButton}</div>
 </div></header>
 {paused&&<div className="store-pause" role="status">استقبال الطلبات متوقف مؤقتًا. يمكنكِ تصفّح المنتجات ومتابعة طلباتك السابقة.</div>}
 <main>
 {view==="home"&&<section className={"hero slide-"+slide} aria-label="تشكيلات المتجر" onTouchStart={e=>{touch.current=e.touches[0].clientX}} onTouchEnd={e=>{const shift=e.changedTouches[0].clientX-touch.current;if(Math.abs(shift)>65)move((slide+(shift>0?1:2))%3)}}>
 <img className="hero-image" src={"/images/"+current.image+".webp"} alt="" key={current.image} fetchPriority="high"/>
 <div className="hero-copy" key={slide} aria-live="polite">
 <h1>{current.title}</h1><p>{current.subtitle}</p>
 <button className="primary cta" onClick={()=>go("all",current.term)}>{current.cta}<ShoppingBag size={20}/></button>
 </div>
 <div className="dots">{slides.map((b,i)=><button aria-label={b.title} className={i===slide?"current":""} key={i} onClick={()=>move(i)} aria-current={i===slide}><span/></button>)}</div>
 </section>}
 {offline&&<p className="error wrap">تعذّر تحميل الأسعار الحالية. <button onClick={refresh}>إعادة المحاولة</button></p>}
 {view==="home"&&categories.length>0&&<section className="wrap categories"><div className="section-head"><h2>تسوّقي حسب القسم</h2><a className="all-link" href="/products">عرض الكل</a></div>
 <div className="cat-grid">{homeCategories.map(c=>
  <a key={c.id} className="category" href={categoryPath(c.id,c.slug)}>
   {cover(c)}<strong>{c.name}</strong>
  </a>)}</div>
</section>}
 {view==="account"?<CustomerAccount key={receipt?.id} customer={customer} onChange={change}
  restoring={restoring} unavailable={unavailable} reload={reload} checkout={resumeCheckout&&count>0}
  cartCount={count} savedCount={saved.length} showBag={()=>open("bag")} showSaved={()=>open("likes")}/>:
 single?<section className="wrap collection single-product">
  <div className="crumbs"><a href="/">الرئيسية</a> / <a href="/products">كل المنتجات</a></div>
  {productContent(single,true)}
 </section>:<section className="wrap collection" id="products">
 {view!=="home"&&<div className="crumbs"><a href="/">الرئيسية</a>{categoryId!==undefined&&<> / <a href="/products">كل المنتجات</a></>}</div>}
 <div className="section-head">{view==="home"?<h2>{heading}</h2>:currentCategory?
  <h1 className="category-title">{cover(currentCategory)}{heading}</h1>:<h1>{heading}</h1>}
 <Select value={sort} onChange={e=>sortBy(e.target.value)} aria-label="ترتيب حسب السعر"><option value="default">ترتيب حسب</option><option value="asc">الأقل سعرًا</option><option value="desc">الأعلى سعرًا</option></Select>
 </div>
 {currentCategory?.description&&<p className="muted category-description">{currentCategory.description}</p>}
 {view!=="home"&&<div className="filters" role="navigation" aria-label="أقسام المنتجات">
  <a className={categoryId===undefined&&view==="all"&&!term?"selected":""} href="/products"><LayoutGrid size={18} aria-hidden="true"/>الكل</a>
  {categories.map(c=><a ref={categoryId===c.id?activeFilter:undefined} className={categoryId===c.id?"selected":""} aria-current={categoryId===c.id?"page":undefined} key={c.id} href={categoryPath(c.id,c.slug)}>
   {cover(c)}{c.name}
  </a>)}
 </div>}
 <div className="product-grid">{(view==="home"?results.slice(0,8):results).map(p=><article key={p.id}>
 <div className="product-image"><button onClick={()=>detailOf(p)} aria-label={p.name}><img src={p.photo} loading="lazy" alt={p.name}/></button>
 {fav(p)}{p.old>p.price&&<span className="sale">خصم {Math.round(100-p.price*100/p.old)}٪</span>}</div>
 <div className="product-info"><a href={"/product/"+encodeURIComponent(slugOf(p))} onClick={e=>{
  if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();detailOf(p)}
 }}><h3>{p.name}</h3><Price p={p}/>{p.details?.soldOut&&<small>نفد المخزون</small>}</a>
 <button className="mini" aria-label={"إضافة للسلة "+p.name} onClick={()=>add(p)}><ShoppingBag size={20}/></button></div>
 </article>)}</div>
 {loaded&&!results.length&&<div className="empty"><p>{categoryId!==undefined?"لا توجد منتجات في هذا القسم حاليًا.":"لا توجد منتجات مطابقة حاليًا."}</p>{(categoryId!==undefined||term||view!=="all")&&<a className="all-link" href="/products">عرض كل المنتجات</a>}</div>}
 {view==="home"&&results.length>8&&<a className="secondary more" href="/products">عرض كل المنتجات</a>}
 </section>}</main>
 <footer>
 <div className="wrap foot-links" role="navigation" aria-label="روابط سريعة">
  <h3>روابط سريعة</h3>
  <div><a href="/account">حسابي</a><a href="/products">كل المنتجات</a>{categories.map(c=><a key={c.id} href={categoryPath(c.id,c.slug)}>{c.name}</a>)}</div>
 </div>
 <div className="wrap foot">
 <Brand name={s.name} logo={s.logo}/>
 <button onClick={()=>open("help")}><Truck size={20}/>الشحن والدفع</button>
 {last&&<button onClick={()=>showTracking(last)}><Package size={20}/>متابعة آخر طلب</button>}
 {s.whatsapp&&<a href={"https://wa.me/2"+s.whatsapp} rel="noreferrer" target="_blank"><MessageCircle size={20}/>تواصلي معنا</a>}
 {networkKeys.some(key=>s.social?.[key])&&<div className="social-links" aria-label="حسابات المتجر">{networkKeys.map(key=>s.social?.[key]&&<a key={key} href={s.social[key]} rel="noopener noreferrer" target="_blank">{networks[key]}</a>)}</div>}
 <span>جميع الأسعار بالجنيه المصري</span></div></footer>
 {customer&&wishlist.error&&panel!=="likes"&&<button className="wishlist-warning" role="alert" onClick={wishlist.reload}>{wishlist.error} إعادة المحاولة</button>}
 {panel&&(panel!=="status"||trackingId)&&(panel!=="success"||receipt)&&<Modal key={panel} title={head[panel]} close={()=>open("")} size={panel==="detail"?"detail":panel==="success"||panel==="status"?"center":""}>
 {panel==="menu"&&<div className="mobile-menu pad"><a href="/account">{customer?"حسابي":"تسجيل الدخول"}</a>{navigation.map(([v,name])=><a key={v} href={viewPath(v)}>{name}</a>)}{categories.length>0&&<h3>الأقسام</h3>}{categories.map(categoryLink)}{last&&<button onClick={()=>showTracking(last)}>متابعة آخر طلب</button>}</div>}
 {panel==="search"&&<div className="pad"><form className="searchbox" onSubmit={e=>{e.preventDefault();go("all",query.trim())}}><Search size={21}/><input autoFocus placeholder="ابحثي عن منتج أو قسم" value={query} maxLength={65} onChange={e=>search(e.target.value)}/>{query&&<button type="button" aria-label="مسح" onClick={()=>search("")}><X size={18}/></button>}</form><h3>{query?"نتائج البحث":"اقتراحات لكِ"}</h3>{matches.map(p=>small(p))}{matches.length?<button className="secondary wide" onClick={()=>go("all",query.trim())}>عرض كل النتائج</button>:empty("جرّبي اسم منتج أو قسم تاني.")}</div>}
 {panel==="likes"&&<div className="pad">
  {restoring||wishlist.loading?<p role="status">جارٍ التحميل…</p>:!customer?<WishlistLogin/>:
   wishlist.error?<p className="error" role="alert">{wishlist.error}<button className="text-button" onClick={wishlist.reload}>إعادة المحاولة</button></p>:
   saved.length?saved.map(p=>small(p)):empty("لسه ما اخترتيش أي قطعة للمفضلة.")}
 </div>}
 {panel==="detail"&&detail&&productContent(detail)}
 {panel==="bag"&&(items.length?<><div className="pad bag-rows">{items.map(p=>small(p,true))}</div>
 <div className="pad checkout-footer">
 {customer?<a href="/account" className="customer-link"><UserRound size={18}/><span>حسابي</span><bdi dir="ltr">{customer.phone}</bdi></a>:
 <p className="customer-link"><UserRound size={18}/>{restoring?"جارٍ التحقق من الحساب…":"سجّلي الدخول أو أنشئي حسابًا لإتمام الطلب. سلتكِ محفوظة."}</p>}
 <Summary subtotal={subtotal} shipping={shippingFree(s,subtotal)?0:s.shipping} estimate={hasRegions(s)||!!s.codFee}/><button className="primary wide" disabled={!loaded||paused||restoring}
 onClick={()=>customer?open("checkout"):window.location.assign("/account?checkout=1")}>{paused?"الطلبات متوقفة مؤقتًا":customer?"إتمام الطلب":"تسجيل الدخول لإتمام الطلب"}</button><button className="text-button wide" onClick={()=>open("")}>متابعة التسوّق</button></div></>:empty("سلة التسوق فارغة حاليًا."))}
 {panel==="checkout"&&!customer&&<div className="pad">
  <p className="customer-note">انتهت الجلسة. سجّلي الدخول لإتمام الطلب بنفس السلة.</p>
  <a className="primary wide" href="/account?checkout=1">تسجيل الدخول</a>
 </div>}
 {panel==="checkout"&&customer&&<Checkout key={customer.phone} profile={customer} store={shop} lines={lines} subtotal={subtotal} back={()=>open("bag")} done={r=>{remember({...r,owner:customer.phone});updateCart({});open("success")}}/>}
 {panel==="success"&&receipt&&<div className="pad receipt"><Check className="stamp"/><h2>تم تسجيل طلبكِ</h2><p>{receipt.method==="cod"?"هنتواصل معاكِ لتأكيد العنوان قبل الشحن.":"هنراجع التحويل ونتواصل معاكِ لتأكيد الطلب."}</p>
 <div className="pair">رقم الطلب<b dir="ltr">{numberOf(receipt.id,receipt.order_number)}</b></div><div className="pair">{methods[receipt.method]}<b>{money(receipt.total)}</b></div><button className="primary wide" onClick={()=>go("home")}>العودة للرئيسية</button></div>}
 {panel==="status"&&trackingId&&<OrderTracking key={trackingId} id={trackingId} expire={expire} paid={paid}/>}
 {panel==="help"&&<div className="pad help"><h3>مصاريف الشحن</h3><p>{hasRegions(s)?"تظهر تكلفة الشحن حسب المحافظة عند إتمام الطلب.":s.shipping?money(s.shipping)+" لكل طلب.":"الشحن مجاني."} {s.freeShippingFrom!=null&&"الشحن مجاني للمنتجات بقيمة "+money(s.freeShippingFrom)+" أو أكثر. "} {!!s.codFee&&"رسوم الدفع عند الاستلام "+money(s.codFee)+"."} هنأكد تفاصيل التوصيل معاكِ على رقم الموبايل المسجّل في الطلب.</p><h3>الدفع</h3><p>الدفع عند الاستلام متاح.{(s.cash||s.instapay)&&" التحويلات بتتراجع قبل تأكيد الطلب."}{s.cards&&shop.cardReady&&" ممكن كمان تدفعي بالبطاقة عن طريق Paymob."}</p></div>}
 </Modal>}
 </>
}

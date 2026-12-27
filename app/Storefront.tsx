"use client";
import {useEffect,useRef,useState} from "react";
import {Search,Heart,ShoppingBag,ChevronDown,Menu,Trash2,Check,Truck,Package,Clock3,Settings2,MessageCircle,Plus,X} from "lucide-react";
import {categories,initial,methods,money,normalize,numberOf,payments,request,states,type Product,type Store,type Order} from "@/lib/catalog";
import {Brand,Modal,Price,Quantity,Select,Summary} from "./ui";
import {Checkout,type Receipt} from "./checkout";

const slides=[
 {image:"hero",title:"أناقتكِ في التفاصيل",subtitle:"اكتشفي إكسسوارات تكمّل إطلالتكِ كل يوم",cta:"تسوّقي الآن",term:""},
 {image:"feature-0",title:"نعومة اللؤلؤ",subtitle:"سلاسل وأقراط بلمسة لؤلؤية رقيقة",cta:"اكتشفي التشكيلة",term:"لؤلؤ"},
 {image:"feature-1",title:"خواتم بطابعكِ",subtitle:"اختاري بين الخطوط الجريئة والتصاميم الناعمة",cta:"تسوّقي الخواتم",term:"خاتم"}
];
type View="home"|"all"|"new"|"sale";
type Panel="menu"|"search"|"likes"|"detail"|"bag"|"checkout"|"success"|"status"|"help"|"";
const navigation:[View,string][]=[["home","الرئيسية"],["all","كل المنتجات"],["new","وصل حديثًا"],["sale","العروض"]];
const titleOf=(v:View)=>navigation.find(n=>n[0]===v)?.[1]||"";
function load<T,>(key:string,fallback:T):T{try{return JSON.parse(localStorage.getItem(key)??"null")??fallback}catch{return fallback}}
function save(key:string,value:any){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}
export default function Storefront({start}:{start:Store|null}){
 const [shop,setShop]=useState<Store>(start??initial),[loaded,ready]=useState(Boolean(start)),[offline,fail]=useState(false);
 const [cart,setCart]=useState<Record<string,number>>({}),[likes,setLikes]=useState<string[]>([]);
 const [view,setView]=useState<View>("home"),[cat,setCat]=useState(-1),[panel,open]=useState<Panel>(""),[dropdown,drop]=useState(false);
 const [sort,sortBy]=useState("default"),[query,search]=useState(""),[term,match]=useState("");
 const [slide,move]=useState(0),[detail,select]=useState<Product|null>(null),[howMany,amount]=useState(1);
 const [receipt,remember]=useState<Receipt|null>(null),[last,lastId]=useState(""),[order,track]=useState<Order|null>(null),[trackError,warn]=useState(false);
 const menu=useRef<HTMLDivElement>(null),touch=useRef(0);
 const {settings:s,products}=shop;
 const cats=categories.map((name,i)=>({name,i,p:products.find(p=>p.category===i)})).filter(c=>c.p);
 const current=slides[slide];
 const items=products.filter(p=>cart[p.id]>0);
 const lines=items.map(p=>({id:p.id,name:p.name,price:p.price,count:cart[p.id]}));
 const count=lines.reduce((a,p)=>a+p.count,0);
 const subtotal=lines.reduce((a,p)=>a+p.count*p.price,0);
 function updateCart(next:Record<string,number>){setCart(next);save("luna-bag",next)}
 function refresh(){
  fail(false);
  request("shop").then(data=>{setShop(data);ready(true);document.title=data.settings.name+" | متجر الإكسسوارات"}).catch(()=>fail(true));
 }
 useEffect(()=>{
  if(!start)refresh();else document.title=start.settings.name+" | متجر الإكسسوارات";setCart(load("luna-bag",{}));setLikes(load("luna-saved",[]));
  const params=new URLSearchParams(location.search),returned=params.get("receipt");
  const recent=localStorage.getItem("luna-last")||"";
  lastId(recent);
  if(returned&&recent===returned){history.replaceState(null,"","/");open("status")}
  const outside=(e:MouseEvent)=>{if(!menu.current?.contains(e.target as Node))drop(false)};
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")drop(false)};
  document.addEventListener("click",outside);document.addEventListener("keydown",key);
  return ()=>{document.removeEventListener("click",outside);document.removeEventListener("keydown",key)}
 },[]);
 useEffect(()=>{
  if(panel!=="status"||!last)return;
  let cancel=false,timer:number;
  track(null);warn(false);
  async function read(){
   try{
    const result=await request("orders?id="+encodeURIComponent(last));
    if(cancel)return;
    track(result);
    if(result.method==="card"&&result.payment==="pending")timer=window.setTimeout(read,5000);
    if(result.method==="card"&&result.payment==="paid"&&load("cleared","")!==last){updateCart({});save("cleared",last)}
   }catch{if(!cancel)warn(true)}
  }
  read();return ()=>{cancel=true;clearTimeout(timer)}
 },[panel,last]);
 function setQty(id:string,n:number){const copy={...cart};if(n<=0)delete copy[id];else copy[id]=Math.min(n,20);updateCart(copy)}
 function add(p:Product,n=1){setQty(p.id,(cart[p.id]||0)+n);open("bag")}
 function toggle(id:string){const next=likes.includes(id)?likes.filter(k=>k!==id):[id,...likes];setLikes(next);save("luna-saved",next)}
 function go(next:View,i=-1,q=""){
  open("");drop(false);setView(next);setCat(i);match(q);sortBy("default");
  window.requestAnimationFrame(()=>{if(next==="home")window.scrollTo({top:0,behavior:"smooth"});else document.getElementById("products")?.scrollIntoView({behavior:"smooth",block:"start"})});
 }
 function detailOf(p:Product){select(p);amount(1);open("detail")}
 function found(p:Product,q:string){return normalize(p.name+" "+p.description+" "+categories[p.category]).includes(normalize(q))}
 const results=products.filter(p=>(view!=="new"||p.recent)&&(view!=="sale"||p.old>p.price)&&(cat===-1||p.category===cat)&&(!term||found(p,term)));
 if(sort!=="default")results.sort((a,b)=>sort==="asc"?a.price-b.price:b.price-a.price);
 const nav=<>{navigation.map(([v,label],index)=><div className="nav-group" key={v}>
 <button className={v===view&&cat===-1?"active":""} onClick={()=>go(v)}>{label}</button>
 {index===1&&<div className="drop" ref={menu}>
 <button className={cat!==-1?"active":""} aria-expanded={dropdown} onClick={()=>drop(!dropdown)}>الأقسام <ChevronDown size={15}/></button>
 {dropdown&&<div className="dropdown">{cats.map(c=><button key={c.i} onClick={()=>go("all",c.i)}>{c.name}</button>)}</div>}
 </div>}</div>)}</>;
 function fav(p:Product){
  const liked=likes.includes(p.id);
  return <button className={"icon fav "+(liked?"liked":"")} aria-pressed={liked} aria-label={(liked?"إزالة من المفضلة ":"إضافة للمفضلة ")+p.name} onClick={()=>toggle(p.id)}><Heart fill={liked?"currentColor":"none"} size={21}/></button>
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
 const bagButton=<button className="icon bag-btn" aria-label={"سلة التسوق، "+count} onClick={()=>open("bag")}><ShoppingBag/><span className="badge">{count}</span></button>;
 const searchButton=<button className="icon" aria-label="بحث" onClick={()=>{search("");open("search")}}><Search/></button>;
 const empty=(label:string)=><div className="empty"><p>{label}</p><button className="primary" onClick={()=>go("all")}>تسوّقي الآن</button></div>;
 const head:Record<Panel,string>={"":"","menu":"القائمة",search:"البحث",likes:"المفضلة",detail:"تفاصيل المنتج",bag:"سلة التسوق",checkout:"إتمام الطلب",success:"تفاصيل الطلب",status:"متابعة الطلب",help:"الشحن والدفع"};
 const saved=products.filter(p=>likes.includes(p.id));
 const matches=products.filter(p=>found(p,query)).slice(0,6);
 return <>
 <header><div className="wrap top">
 <div className="mobile-tools"><button className="icon" aria-label="القائمة" onClick={()=>open("menu")}><Menu/></button>{searchButton}</div>
 <button className="logo" aria-label="الصفحة الرئيسية" onClick={()=>go("home")}><Brand name={s.name}/></button>
 <nav>{nav}</nav>
 <div className="tools">{bagButton}<button className="icon" aria-label="المفضلة" onClick={()=>open("likes")}><Heart/>{saved.length>0&&<span className="badge">{saved.length}</span>}</button>{searchButton}</div>
 </div></header>
 <main>
 <section className={"hero slide-"+slide} aria-label="تشكيلات المتجر" onTouchStart={e=>{touch.current=e.touches[0].clientX}} onTouchEnd={e=>{const shift=e.changedTouches[0].clientX-touch.current;if(Math.abs(shift)>65)move((slide+(shift>0?1:2))%3)}}>
 <img className="hero-image" src={"/images/"+current.image+".webp"} alt="" key={current.image} fetchPriority="high"/>
 <div className="hero-copy" key={slide} aria-live="polite">
 <h1>{current.title}</h1><p>{current.subtitle}</p>
 <button className="primary cta" onClick={()=>go("all",-1,current.term)}>{current.cta}<ShoppingBag size={20}/></button>
 </div>
 <div className="dots">{slides.map((b,i)=><button aria-label={b.title} className={i===slide?"current":""} key={i} onClick={()=>move(i)} aria-current={i===slide}><span/></button>)}</div>
 </section>
 {offline&&<p className="error wrap">تعذّر تحميل الأسعار الحالية. <button onClick={refresh}>إعادة المحاولة</button></p>}
 <section className="wrap categories"><div className="section-head"><h2>تسوّقي حسب القسم</h2><button className="all-link" onClick={()=>go("all")}>عرض الكل</button></div>
 <div className="cat-grid">{cats.map(c=><button key={c.i} className={"category "+(c.i===cat?"selected":"")} onClick={()=>go("all",c.i)}>
 <span><img src={c.p!.photo} alt=""/></span><strong>{c.name}</strong>
 </button>)}</div></section>
 <section className="wrap collection" id="products"><div className="section-head"><h2>{term?"نتائج البحث عن «"+term+"»":cat!==-1?categories[cat]:view==="home"?"مختارات لكِ":titleOf(view)}</h2>
 <Select value={sort} onChange={e=>sortBy(e.target.value)} aria-label="ترتيب حسب السعر"><option value="default">ترتيب حسب</option><option value="asc">الأقل سعرًا</option><option value="desc">الأعلى سعرًا</option></Select>
 </div>
 {(view!=="home"||term)&&<div className="filters"><button className={cat===-1&&view==="all"&&!term?"selected":""} onClick={()=>go("all")}>الكل</button>{cats.map(c=><button className={cat===c.i?"selected":""} key={c.i} onClick={()=>go("all",c.i)}>{c.name}</button>)}</div>}
 <div className="product-grid">{(view==="home"?results.slice(0,8):results).map(p=><article key={p.id}>
 <div className="product-image"><button onClick={()=>detailOf(p)} aria-label={p.name}><img src={p.photo} loading="lazy" alt={p.name}/></button>
 {fav(p)}{p.old>p.price&&<span className="sale">خصم {Math.round(100-p.price*100/p.old)}٪</span>}</div>
 <div className="product-info"><button onClick={()=>detailOf(p)}><h3>{p.name}</h3><Price p={p}/></button>
 <button className="mini" aria-label={"إضافة للسلة "+p.name} onClick={()=>add(p)}><ShoppingBag size={20}/></button></div>
 </article>)}</div>
 {!results.length&&empty("لا توجد منتجات مطابقة حاليًا.")}
 {view==="home"&&results.length>8&&<button className="secondary more" onClick={()=>go("all")}>عرض كل المنتجات</button>}
 </section></main>
 <footer><div className="wrap foot">
 <Brand name={s.name}/>
 <button onClick={()=>open("help")}><Truck size={20}/>الشحن والدفع</button>
 {last&&<button onClick={()=>open("status")}><Package size={20}/>متابعة آخر طلب</button>}
 {s.whatsapp&&<a href={"https://wa.me/2"+s.whatsapp} rel="noreferrer" target="_blank"><MessageCircle size={20}/>تواصلي معنا</a>}
 {shop.owner&&<a href="/admin"><Settings2 size={19}/>لوحة الإدارة</a>}
 <span>جميع الأسعار بالجنيه المصري</span></div></footer>
 {panel&&<Modal key={panel} title={head[panel]} close={()=>open("")} size={panel==="detail"?"detail":panel==="success"||panel==="status"?"center":""}>
 {panel==="menu"&&<div className="mobile-menu pad">{navigation.map(([v,name])=><button key={v} onClick={()=>go(v)}>{name}</button>)}<h3>الأقسام</h3>{cats.map(c=><button key={c.i} onClick={()=>go("all",c.i)}>{c.name}</button>)}{last&&<button onClick={()=>open("status")}>متابعة آخر طلب</button>}</div>}
 {panel==="search"&&<div className="pad"><form className="searchbox" onSubmit={e=>{e.preventDefault();go("all",-1,query.trim())}}><Search size={21}/><input autoFocus placeholder="ابحثي عن منتج أو قسم" value={query} maxLength={65} onChange={e=>search(e.target.value)}/>{query&&<button type="button" aria-label="مسح" onClick={()=>search("")}><X size={18}/></button>}</form><h3>{query?"نتائج البحث":"اقتراحات لكِ"}</h3>{matches.map(p=>small(p))}{matches.length?<button className="secondary wide" onClick={()=>go("all",-1,query.trim())}>عرض كل النتائج</button>:empty("جرّبي اسم منتج أو قسم تاني.")}</div>}
 {panel==="likes"&&<div className="pad">{saved.length?saved.map(p=>small(p)):empty("لسه ما اخترتيش أي قطعة للمفضلة.")}</div>}
 {panel==="detail"&&detail&&<div className="detail-content"><img src={detail.photo} alt={detail.name}/><div><span className="muted">{categories[detail.category]}</span><h2>{detail.name}</h2><Price p={detail}/><p>{detail.description}</p><div className="pair"><Quantity value={howMany} change={amount}/>{fav(detail)}</div>
 <button className="primary wide" disabled={(cart[detail.id]||0)+howMany>20} onClick={()=>add(detail,howMany)}><ShoppingBag size={20}/>أضيفي للسلة</button>{(cart[detail.id]||0)+howMany>20&&<p>الحد الأقصى ٢٠ قطعة من المنتج.</p>}</div></div>}
 {panel==="bag"&&(items.length?<><div className="pad bag-rows">{items.map(p=>small(p,true))}</div>
 <div className="pad checkout-footer"><Summary subtotal={subtotal} shipping={s.shipping}/><button className="primary wide" disabled={!loaded} onClick={()=>open("checkout")}>إتمام الطلب</button><button className="text-button wide" onClick={()=>open("")}>متابعة التسوّق</button></div></>:empty("سلة التسوق فارغة حاليًا."))}
 {panel==="checkout"&&<Checkout store={shop} lines={lines} subtotal={subtotal} back={()=>open("bag")} done={r=>{remember(r);updateCart({});lastId(r.id);localStorage.setItem("luna-last",r.id);open("success")}}/>}
 {panel==="success"&&receipt&&<div className="pad receipt"><Check className="stamp"/><h2>تم تسجيل طلبكِ</h2><p>{receipt.method==="cod"?"هنتواصل معاكِ لتأكيد العنوان قبل الشحن.":"هنراجع التحويل ونتواصل معاكِ لتأكيد الطلب."}</p>
 <div className="pair">رقم الطلب<b dir="ltr">{numberOf(receipt.id)}</b></div><div className="pair">{methods[receipt.method]}<b>{money(receipt.total)}</b></div><button className="primary wide" onClick={()=>go("home")}>العودة للرئيسية</button></div>}
 {panel==="status"&&<div className="pad receipt"><Clock3 className="stamp"/><h2>طلب رقم <bdi>{numberOf(last)}</bdi></h2>{order?<><div className="pair">حالة الطلب<b>{states[order.status]}</b></div><div className="pair">{methods[order.method]}<b>{payments[order.payment]}</b></div><div className="pair">الإجمالي<b>{money(order.total)}</b></div>{order.method==="card"&&order.payment==="pending"&&<p>في انتظار تأكيد Paymob. لا تعيدي الدفع أثناء المراجعة.</p>}</>:<p>{trackError?"تعذر الوصول للطلب.":"جارٍ استرجاع حالة الطلب…"}</p>}</div>}
 {panel==="help"&&<div className="pad help"><h3>مصاريف الشحن</h3><p>{s.shipping?money(s.shipping)+" لكل طلب.":"الشحن مجاني."} هنأكد تفاصيل التوصيل معاكِ على رقم الموبايل المسجّل في الطلب.</p><h3>الدفع</h3><p>الدفع عند الاستلام متاح.{(s.cash||s.instapay)&&" التحويلات بتتراجع قبل تأكيد الطلب."}{s.cards&&shop.cardReady&&" ممكن كمان تدفعي بالبطاقة عن طريق Paymob."}</p></div>}
 </Modal>}
 </>
}

"use client";
import {useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Printer} from "lucide-react";
import JsBarcode from "jsbarcode";
import {useStoreAppearance} from "../StoreAppearance";
import {storeIcon,digits,money,type Product} from "@/lib/catalog";
import {validGTIN} from "@/lib/product-codes";
import {Modal,Select} from "../ui";
import "./printing.css";

const sizes={small:[40,25],large:[50,30],wide:[50,25]} as const;
type Size=keyof typeof sizes;
type Paper=Size|"a4"|"receipt";
export type LabelItem={name:string;variant?:string;price:number;sku:string;barcode:string};

export function labelItems(p:Product):LabelItem[]{
 const details=p.details??{};
 const base={name:p.name,price:p.price,sku:details.sku??"",barcode:details.barcode??""};
 return [base,...(details.variants??[]).map(v=>({
  name:p.name,variant:v.values.join(" / "),price:v.price??p.price,sku:v.sku??"",barcode:v.barcode??""
 }))];
}

// Print a snapshot outside the dialog. Never copy controls or expose other orders.
async function printPaper(source:HTMLElement,paper:Paper,copies:number){
 const root=document.createElement("div");
 root.className="print-host";
 root.dir="rtl";
 const style=document.createElement("style");
 style.nonce=document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce??"";
 const clear=()=>{root.remove();style.remove();window.removeEventListener("afterprint",clear)};
 try{
  await document.fonts.ready;
  await Promise.all([...source.querySelectorAll("img")].map(img=>img.decode().catch(()=>{})));
  if(!source.isConnected)return;
  for(let i=0;i<copies;i++)root.appendChild(source.cloneNode(true));
  document.body.appendChild(root);
  const height=paper==="receipt"?Math.ceil(root.getBoundingClientRect().height*25.4/96)+2:0;
  const size=paper==="a4"?"A4 portrait":paper==="receipt"?"80mm "+height+"mm":
   sizes[paper].map(n=>n+"mm").join(" ");
  // Page dimensions only come from the fixed formats above or measured receipt height.
  style.textContent="@page {size: "+size+"; margin: "+(paper==="a4"?"10mm":"0")+";"+
   ["top-left","top-center","top-right","bottom-left","bottom-center","bottom-right"].map(pos=>"@"+pos+"{content:''}").join("")+"}";
  document.head.appendChild(style);
  window.addEventListener("afterprint",clear,{once:true});
  window.print();
 }catch(err){clear();throw err}
}

export function PrintButton({source,paper,copies=1,disabled=false}:{source:{current:HTMLElement|null};paper:Paper;copies?:number;disabled?:boolean}){
 const [preparing,setPreparing]=useState(false),[error,setError]=useState(false);
 async function run(){
  if(!source.current||preparing||disabled)return;
  setError(false);setPreparing(true);
  try{await printPaper(source.current,paper,copies)}
  catch{setError(true)}finally{setPreparing(false)}
 }
 return <>
  <p className="print-hint">لإخفاء التاريخ والرابط، يلزم إلغاء «الرؤوس والتذييلات» من إعدادات الطباعة.{paper!=="a4"&&" المقاس الفعلي 100%، بدون هوامش، وعدد النسخ في الطابعة 1."}</p>
  {error&&<p className="error" role="alert">تعذّر تجهيز الطباعة. يرجى إعادة المحاولة.</p>}
  <button type="button" className="primary wide" disabled={preparing||disabled} onClick={run}>
   <Printer size={18}/>{preparing?"جارٍ التجهيز…":"طباعة"}
  </button>
 </>;
}

function Bars({value}:{value:string}){
 const ref=useRef<SVGSVGElement>(null);
 useLayoutEffect(()=>{
  const svg=ref.current!;
  const format=value.length===13?"EAN13":value.length===12?"UPC":value.length===8?"EAN8":"ITF14";
  JsBarcode(svg,value,{format,flat:true,width:2,height:72,displayValue:false,
   margin:0,marginLeft:24,marginRight:24,lineColor:"#000",background:"#fff"});
  svg.setAttribute("preserveAspectRatio","none");
 },[value]);
 return <svg ref={ref} aria-label={"باركود "+value} role="img"/>;
}

export function BarcodeDialog({items,start=0,close,draft=false}:{items:LabelItem[];start?:number;close:()=>void;draft?:boolean}){
 const {name,logo}=useStoreAppearance();
 const ref=useRef<HTMLDivElement>(null);
 const [size,resize]=useState<Size>("small"),[qty,count]=useState("1"),[price,show]=useState(true);
 const [index,choose]=useState(start);
 const item=items[index],n=Number(qty);
 const validCount=Number.isInteger(n)&&n>0&&n<=500;
 const valid=validGTIN(item.barcode)&&!!item.sku.trim();
 return createPortal(<Modal title="طباعة باركود" size="center print-dialog" close={close}>
  <div className="print-options">
   {items.length>1&&<label>المنتج أو المتغير<Select value={index} onChange={e=>choose(Number(e.target.value))}>
    {items.map((it,i)=><option key={i} value={i}>{it.variant||"المنتج الأساسي"}</option>)}
   </Select></label>}
   {valid?<div className="label-preview">
    <div className={"sticker "+size} ref={ref} dir="rtl">
     <div dir="ltr" className="sticker-store">
      {logo&&<img key={logo} src={storeIcon(logo)} alt="" onError={e=>{e.currentTarget.hidden=true}}/>}
      <bdi className={name.length>26?"long":name.length>17?"compact":""}>{name}</bdi>
     </div>
     <div className="sticker-name"><bdi>{item.name}</bdi>{item.variant&&<bdi> · {item.variant}</bdi>}</div>
     <Bars value={item.barcode}/>
     <div dir="ltr" className="sticker-number">{item.barcode}</div>
     <div className="sticker-bottom">
      <span className="sticker-sku" dir="ltr">{item.sku}</span>{price&&<strong>{money(item.price)}</strong>}
     </div>
    </div>
   </div>:<p role="alert" className="error">يلزم حفظ رمز SKU وباركود صالحين من تعديل المنتج.</p>}
   <div className="label-controls">
    <label>مقاس الملصق (مم)<Select dir="ltr" value={size} onChange={e=>resize(e.target.value as Size)}>
     {Object.entries(sizes).map(([key,title])=><option value={key} key={key}>{title.join(" × ")}</option>)}
    </Select></label>
    <label>عدد النسخ<input type="text" dir="ltr" inputMode="numeric" maxLength={3} value={qty} onChange={e=>count(digits(e.target.value).replace(/\D/g,""))}/></label>
   </div>
   {!validCount&&<p className="error" role="alert">عدد النسخ من 1 إلى 500.</p>}
   <label className="checklabel"><input type="checkbox" checked={price} onChange={e=>show(e.target.checked)}/>إظهار السعر على الملصق</label>
   {draft&&<p className="draft-note">المعاينة من بيانات النموذج الحالية. الطباعة لا تحفظ التعديلات.</p>}
   <PrintButton source={ref} paper={size} copies={n} disabled={!valid||!validCount}/>
  </div>
 </Modal>,document.body);
}

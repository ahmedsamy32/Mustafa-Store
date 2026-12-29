import {categoryImageAllowed} from "./catalog.ts";

export type HeroSlide={image:string;title:string;subtitle:string;cta:string;href:string};

export const defaultSlides:HeroSlide[]=[
 {image:"/images/hero.webp",title:"الأناقة في التفاصيل",subtitle:"إكسسوارات تكمّل كل إطلالة",cta:"التسوّق الآن",href:"/products"},
 {image:"/images/feature-0.webp",title:"نعومة اللؤلؤ",subtitle:"سلاسل وأقراط بلمسة لؤلؤية رقيقة",cta:"عرض التشكيلة",href:"/products?q=لؤلؤ"},
 {image:"/images/feature-1.webp",title:"خواتم لكل ذوق",subtitle:"من الخطوط الجريئة إلى التصاميم الناعمة",cta:"عرض الخواتم",href:"/products?q=خاتم"}
];

export function heroImageAllowed(src:string){
 return !/[\\\u0000-\u001f\u007f]/.test(src)&&categoryImageAllowed(src);
}

export function heroLinkAllowed(href:string){
 if(!href||href.length>2048||href!==href.trim()||/[\\\u0000-\u001f\u007f]/.test(href))return false;
 if(href.startsWith("#"))return href.length>1;
 if(href.startsWith("/"))return !href.startsWith("//");
 return /^https:\/\//i.test(href)&&categoryImageAllowed(href);
}

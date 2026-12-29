import {cache} from "react";
import {notFound} from "next/navigation";
import {pageStore} from "../../page-settings";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {env} from "cloudflare:workers";
import {storeName} from "@/lib/catalog";
import {productMetadata,slugOf} from "@/lib/products";
import Storefront from "../../Storefront";

export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>};
const lookup=cache(async(slug:string)=>{
 const store=await pageStore();
 const products=store.products.filter(p=>p.shown);
 let decoded:string;
 try{decoded=decodeURIComponent(slug).normalize("NFC")}catch{notFound()}
 const product=products.find(p=>slugOf(p)===decoded);
 if(!product)notFound();
 return {store:{...store,products},product};
});
async function storefrontOrigin(){
 const configured=env.STORE_PUBLIC_URL?.trim();
 if(configured&&/^https:\/\/[a-z0-9.-]+\/?$/i.test(configured))return new URL(configured).origin;
 const host=(await headers()).get("host");
 if(!host||!/^(?:[a-z0-9.-]+|\[::1\])(?::\d{1,5})?$/i.test(host))return;
 const local=/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
 return (local?"http://":"https://")+host;
}
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {product}=await lookup((await params).slug);
 const {metaTitle:title,metaDescription:description}=productMetadata(product);
 const origin=await storefrontOrigin();
 return {
  title,description,
  openGraph:{
   title,description,type:"website",siteName:storeName,locale:"ar_EG",
   url:origin?origin+"/product/"+encodeURIComponent(slugOf(product)):undefined,
   images:origin&&product.photo?[{url:origin+product.photo,alt:product.name}]:undefined
  }
 };
}
export default async function ProductPage({params}:Props){
 const {store,product}=await lookup((await params).slug);
 return <Storefront start={store} view="all" productId={product.id}/>;
}

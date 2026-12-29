import {cache} from "react";
import {notFound} from "next/navigation";
import {pageStore,storefrontOrigin} from "../../page-settings";
import type {Metadata} from "next";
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
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {store,product}=await lookup((await params).slug);
 const {name}=store.settings;
 const {metaTitle:title,metaDescription:description}=productMetadata(product,name);
 const origin=await storefrontOrigin();
 return {
  title,description,
  openGraph:{
   title,description,type:"website",siteName:name,locale:"ar_EG",
   url:origin?origin+"/product/"+encodeURIComponent(slugOf(product)):undefined,
   images:origin&&product.photo?[{url:origin+product.photo,alt:product.name}]:undefined
  }
 };
}
export default async function ProductPage({params}:Props){
 const {store,product}=await lookup((await params).slug);
 return <Storefront start={store} view="all" productId={product.id}/>;
}

import {cache} from "react";
import {notFound} from "next/navigation";
import {pageStore} from "../../page-settings";
import {slugOf} from "@/lib/products";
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
export async function generateMetadata({params}:Props){
 const {store,product}=await lookup((await params).slug);
 return {title:product.details?.metaTitle||product.name+" | "+store.settings.name,
  description:product.details?.metaDescription||product.details?.short||product.description.slice(0,160)};
}
export default async function ProductPage({params}:Props){
 const {store,product}=await lookup((await params).slug);
 return <Storefront start={store} view="all" productId={product.id}/>;
}

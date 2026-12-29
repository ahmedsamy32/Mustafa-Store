import {notFound} from "next/navigation";
import {pageStore} from "./page-settings";
import Storefront,{type View} from "./Storefront";

export default async function StorePage({view,categoryId,categorySlug,term}:{view:View;categoryId?:number;categorySlug?:string;term?:string}){
 const store=await pageStore().catch(()=>null);
 if(categorySlug!==undefined){
  if(!store)throw new Error("Catalog unavailable");
  categoryId=store.categories.find(c=>c.slug===categorySlug)?.id;
  if(categoryId===undefined)notFound();
 }
 if(store&&categoryId!==undefined&&!store.categories.some(c=>c.id===categoryId))notFound();
 // The cart, saved items and search still work across categories.
 const start=store?{...store,products:store.products.filter(p=>p.shown)}:null;
 return <Storefront start={start} view={view} categoryId={categoryId} term={term}/>;
}

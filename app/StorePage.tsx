import {notFound} from "next/navigation";
import {getStore} from "@/lib/backend";
import Storefront,{type View} from "./Storefront";

export default async function StorePage({view,categoryId,term}:{view:View;categoryId?:number;term?:string}){
 const store=await getStore().catch(()=>null);
 if(store&&categoryId!==undefined&&!store.categories.some(c=>c.id===categoryId))notFound();
 // The cart, saved items and search still work across categories.
 const start=store?{...store,products:store.products.filter(p=>p.shown)}:null;
 return <Storefront start={start} view={view} categoryId={categoryId} term={term}/>;
}

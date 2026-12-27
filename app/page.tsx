import {headers} from "next/headers";
import Storefront from "./Storefront";
import {getStore,owner} from "@/lib/backend";

export const dynamic="force-dynamic";
export default async function Page(){
 const h=await headers();
 try{
  const store=await getStore();
  const data={...store,owner:await owner({headers:h}),products:store.products.filter(p=>p.shown)};
  return <Storefront start={data}/>;
 }catch{
  console.error("Could not load store data");
  return <Storefront start={null}/>;
 }
}

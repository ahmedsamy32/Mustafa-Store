import type {Metadata} from "next";
import {pageIdentity} from "../page-settings";
import StorePage from "../StorePage";

export const dynamic="force-dynamic";
export async function generateMetadata():Promise<Metadata>{
 const {name}=await pageIdentity();
 return {title:"حسابي | "+name,robots:{index:false,follow:false}};
}

export default function AccountPage(){
 return <StorePage view="account"/>;
}

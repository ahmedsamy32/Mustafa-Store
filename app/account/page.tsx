import type {Metadata} from "next";
import {storeName} from "@/lib/catalog";
import StorePage from "../StorePage";

export const dynamic="force-dynamic";
export const metadata:Metadata={
 title:"حسابي | "+storeName,
 robots:{index:false,follow:false}
};

export default function AccountPage(){
 return <StorePage view="account"/>;
}

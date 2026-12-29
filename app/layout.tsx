import type {Metadata} from "next";
import {storeIcon} from "@/lib/catalog";
import {pageIdentity,storefrontOrigin} from "./page-settings";
import {StoreAppearance} from "./StoreAppearance";
import "./globals.css";

export const dynamic="force-dynamic";
export async function generateMetadata():Promise<Metadata>{
 const {name,logo}=await pageIdentity();
 const href=storeIcon(logo);
 const origin=logo?await storefrontOrigin():undefined;
 const title=name+" | متجر الإكسسوارات";
 const description="تشكيلة من الحُلي والشنط والساعات والنظارات وإكسسوارات الشعر والموبايل.";
 return {
  title,description,applicationName:name,
  openGraph:{title,description,siteName:name,locale:"ar_EG",type:"website",
   images:origin?[{url:origin+href,alt:name}]:undefined},
  icons:{icon:href,apple:href},
  referrer:"no-referrer"
 };
}
export default async function RootLayout({children}:{children:React.ReactNode}){
 const identity=await pageIdentity();
 return <html lang="ar" dir="rtl"><body><StoreAppearance initial={identity}>{children}</StoreAppearance></body></html>;
}

import type { Metadata } from "next";
import {storeName} from "@/lib/catalog";
import {pageSettings} from "./page-settings";
import {storeIcon} from "@/lib/store-icon";
import {StoreAppearance} from "./StoreAppearance";
import "./globals.css";
export const dynamic="force-dynamic";
export async function generateMetadata():Promise<Metadata>{
 const data=await pageSettings().catch(()=>null);
 const href=storeIcon(data?.publicData.settings.logo);
 return {
  title: storeName+" | متجر الإكسسوارات",
  description: "اكتشفي تشكيلة من الحُلي والشنط والساعات والنظارات وإكسسوارات الشعر والموبايل.",
  icons:{icon:href,apple:href},
  referrer:"no-referrer"
 };
}
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="ar" dir="rtl"><body><StoreAppearance/>{children}</body></html>
}

import type { Metadata } from "next";
import {storeName} from "@/lib/catalog";
import "./globals.css";
export const dynamic="force-dynamic";
export const metadata: Metadata = {
  title: storeName+" | متجر الإكسسوارات",
  description: "اكتشفي تشكيلة من الحُلي والشنط والساعات والنظارات وإكسسوارات الشعر والموبايل.",
  icons: {icon:"/favicon.svg"},
  referrer:"no-referrer"
};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>
}

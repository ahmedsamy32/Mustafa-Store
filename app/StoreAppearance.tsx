"use client";
import {useEffect} from "react";
import {request,type Settings} from "@/lib/catalog";
import {storeIcon} from "@/lib/store-icon";

type Appearance=Pick<Settings,"logo"|"heroSlides">;
const subscribers=new Set<(value:Appearance)=>void>();
let channel:BroadcastChannel|undefined;

export function setIcons(logo?:string){
 const href=storeIcon(logo);
 for(const rel of ["icon","apple-touch-icon"]){
  const links=document.querySelectorAll<HTMLLinkElement>('link[rel="'+rel+'"]');
  if(!links.length){
   const link=document.createElement("link");
   link.rel=rel;link.href=href;
   document.head.appendChild(link);
  }else for(const link of links){
   if(link.getAttribute("href")!==href)link.href=href;
  }
 }
}

export function publishAppearance(logo?:string){
 setIcons(logo);
 // Other tabs can change their icon immediately, even on a slow connection.
 channel?.postMessage({type:"refresh",logo:logo??""});
}

export function subscribeAppearance(listener:(value:Appearance)=>void){
 subscribers.add(listener);
 return ()=>{subscribers.delete(listener)};
}

export function StoreAppearance(){
 useEffect(()=>{
  let latest=0;
  async function refresh(){
   const version=++latest;
   try{
    const {settings}=await request("shop");
    if(version!==latest)return;
    const {logo,heroSlides}=settings;
    setIcons(logo);
    for(const listener of subscribers)listener({logo,heroSlides});
   }catch{/* Keep the rendered settings when temporarily offline. */}
  }
  const restored=(e:PageTransitionEvent)=>{if(e.persisted)void refresh()};
  window.addEventListener("pageshow",restored);
  if(typeof BroadcastChannel!=="undefined"){
   channel=new BroadcastChannel("mustafa-appearance");
   channel.onmessage=({data})=>{
    if(data?.type!=="refresh"||typeof data.logo!=="string")return;
    setIcons(data.logo);
    void refresh();
   };
  }
  return ()=>{
   latest++;
   channel?.close();channel=undefined;
   window.removeEventListener("pageshow",restored);
  };
 },[]);
 return null;
}

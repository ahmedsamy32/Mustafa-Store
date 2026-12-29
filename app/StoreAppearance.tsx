"use client";
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {storeIcon,storeIdentity,request,type Settings,type StoreIdentity,type Store} from "@/lib/catalog";

type Appearance=Pick<Settings,"name"|"logo"|"heroSlides">;
type AppearanceState=Appearance&{apply:(settings:Appearance,broadcast?:boolean)=>void};
const AppearanceContext=createContext<AppearanceState|null>(null);
export function useStoreAppearance(){
 const current=useContext(AppearanceContext);
 if(!current)throw Error("Missing StoreAppearance");
 return current;
}

function setIcons(logo?:string){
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

export function StoreAppearance({initial,children}:{initial:StoreIdentity;children:ReactNode}){
 const [appearance,setAppearance]=useState<Appearance>(initial);
 const channel=useRef<BroadcastChannel|null>(null);
 const latest=useRef(0);
 const apply=useCallback((settings:Appearance,broadcast=false)=>{
  latest.current++;
  setAppearance({...storeIdentity(settings),heroSlides:settings.heroSlides});
  if(broadcast)channel.current?.postMessage({type:"refresh"});
 },[]);
 const {name,logo}=appearance;
 useEffect(()=>{
  setIcons(logo);
  for(const el of document.querySelectorAll<HTMLMetaElement>('meta[property="og:site_name"],meta[name="application-name"]'))el.content=name;
 },[name,logo]);
 useEffect(()=>{
  async function refresh(){
   const version=++latest.current;
   try{
    const {settings}:Store=await request("shop");
    if(version===latest.current)apply(settings);
   }catch{/* Keep the last confirmed settings when temporarily offline. */}
  }
  const restored=(e:PageTransitionEvent)=>{if(e.persisted)void refresh()};
  window.addEventListener("pageshow",restored);
  if(typeof BroadcastChannel!=="undefined"){
   channel.current=new BroadcastChannel("mustafa-appearance");
   channel.current.onmessage=({data})=>{if(data?.type==="refresh")void refresh()};
  }
  return ()=>{
   latest.current++;
   channel.current?.close();channel.current=null;
   window.removeEventListener("pageshow",restored);
  };
 },[apply]);
 return <AppearanceContext.Provider value={{...appearance,apply}}>{children}</AppearanceContext.Provider>;
}

import {cache} from "react";
import {db,getStore} from "@/lib/backend";
import {storeIdentity} from "@/lib/catalog";
import {headers} from "next/headers";
import {env} from "cloudflare:workers";

// Share the settings snapshot between metadata and the storefront for this render only.
export const pageSettings=cache(()=>db.readSettings());
export const pageStore=()=>getStore(pageSettings());

// Only public identity fields may cross the server/client boundary in the root layout.
export const pageIdentity=cache(async()=>{
 const data=await pageSettings().catch(()=>null);
 return storeIdentity(data?.publicData.settings);
});

export const storefrontOrigin=cache(async()=>{
 const configured=env.STORE_PUBLIC_URL?.trim();
 if(configured&&/^https:\/\/[a-z0-9.-]+\/?$/i.test(configured))return new URL(configured).origin;
 const host=(await headers()).get("host");
 if(!host||!/^(?:[a-z0-9.-]+|\[::1\])(?::\d{1,5})?$/i.test(host))return;
 const local=/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
 return (local?"http://":"https://")+host;
});

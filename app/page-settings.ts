import {cache} from "react";
import {db,getStore} from "@/lib/backend";

// Share the settings snapshot between metadata and the storefront for this render only.
export const pageSettings=cache(()=>db.readSettings());
export const pageStore=()=>getStore(pageSettings());

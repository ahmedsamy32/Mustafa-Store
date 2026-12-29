// Uploads have immutable, unique image keys. Change the version only when the logo changes.
export function storeIcon(logo?:string){
 return logo&&/^\/api\/image\/[a-f0-9-]{36}$/.test(logo)?logo+"?v="+logo.slice(-12):"/favicon.svg";
}

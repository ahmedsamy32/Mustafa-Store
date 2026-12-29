import {NextRequest,NextResponse} from "next/server";

// The browser and the server renderer must see the same per-response nonce.
export function proxy(request:NextRequest){
 const page=!request.nextUrl.pathname.startsWith("/api/");
 const production=process.env.NODE_ENV==="production";
 const headers=new Headers(request.headers);
 headers.delete("content-security-policy");
 headers.delete("content-security-policy-report-only");
 headers.delete("x-nonce");
 let policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
 if(page && production){
  const path=request.nextUrl.pathname;
  const categoryImages=path==="/"||path==="/admin"||path==="/products"||path.startsWith("/category/");
  const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  policy=[
   "default-src 'self'",
   "script-src 'self' 'nonce-"+nonce+"' 'strict-dynamic'",
   "style-src 'self' 'nonce-"+nonce+"'",
   "img-src 'self' data: blob:"+(categoryImages?" https:":""),
   "font-src 'self'",
   "connect-src 'self'",
   "object-src 'none'",
   "frame-src 'none'",
   "frame-ancestors 'none'",
   "form-action 'self'",
   "base-uri 'none'"
  ].join("; ");
  headers.set("Content-Security-Policy",policy);
  headers.set("x-nonce",nonce);
 }
 const response=NextResponse.next({request:{headers}});
 const out=response.headers;
 // Development needs Vite's injected modules and live-reload connection.
 if(production||!page)out.set("Content-Security-Policy",policy);
 if(page)out.set("Cache-Control","private, no-store");
 if(request.nextUrl.protocol==="https:")out.set("Strict-Transport-Security","max-age=31536000");
 out.set("X-Content-Type-Options","nosniff");
 out.set("X-Frame-Options","DENY");
 out.set("Referrer-Policy","no-referrer");
 out.set("Permissions-Policy","camera=(), microphone=(), geolocation=(), usb=()");
 out.set("Cross-Origin-Opener-Policy","same-origin");
 out.set("Cross-Origin-Resource-Policy","same-origin");
 if(request.nextUrl.pathname.startsWith("/admin")||request.nextUrl.pathname==="/account")out.set("X-Robots-Tag","noindex, nofollow");
 return response;
}

export const config={matcher:["/","/account","/products","/product/:path*","/category/:path*","/admin/:path*","/api/:path*"]};

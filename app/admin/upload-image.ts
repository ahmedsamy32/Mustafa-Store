export async function upload(file:File){
 if(!file.type.startsWith("image/")||file.size>16000000)throw new Error("يرجى اختيار صورة بحجم أقل من ١٦ ميجابايت.");
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement("canvas"),scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
 canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const body=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/webp",.89));
 if(!body||body.type!=="image/webp")throw new Error("تعذّر معالجة الصورة. يرجى استخدام متصفح حديث.");
 const r=await fetch("/api/upload",{method:"POST",headers:{"Content-Type":"image/webp"},body});
 if(!r.ok){
  const result=await r.json().catch(()=>null) as {error?:string}|null;
  throw new Error(result?.error||"تعذّر رفع الصورة. يرجى اختيار صورة أصغر.");
 }
 return (await r.json() as {photo:string}).photo;
}

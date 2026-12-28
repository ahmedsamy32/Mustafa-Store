import {notFound} from "next/navigation";
import StorePage from "../../StorePage";

export const dynamic="force-dynamic";
export default async function CategoryPage({params}:{params:Promise<{id:string}>}){
 let id:string;
 try{id=decodeURIComponent((await params).id).normalize("NFC")}catch{notFound()}
 if(!/^(0|[1-9]\d{0,9})$/.test(id)){
  if(!/^[\p{L}\p{N}_-]{1,96}$/u.test(id))notFound();
  return <StorePage view="all" categorySlug={id}/>;
 }
 if(Number(id)>2147483647)notFound();
 return <StorePage view="all" categoryId={Number(id)}/>;
}

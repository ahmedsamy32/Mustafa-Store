import StorePage from "../StorePage";

export const dynamic="force-dynamic";
export default async function ProductsPage({searchParams}:{searchParams:Promise<{view?:string;q?:string}>}){
 const {view,q}=await searchParams;
 const term=typeof q==="string"?q.trim().slice(0,65):"";
 return <StorePage view={!term&&(view==="new"||view==="sale")?view:"all"} term={term}/>;
}

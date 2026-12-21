import { NextResponse } from "next/server";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
import { buildFinancialReport } from "@/features/erp/financial-reports.mjs";
export const runtime="nodejs";export const dynamic="force-dynamic";
const DB=process.env.BADE3_CORE_DATABASE_ID??process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID??"bella_roses";
type Row=Record<string,unknown>;
const q=(method:string,attribute?:string,values?:unknown[])=>JSON.stringify({method,...(attribute?{attribute}:{}),...(values?{values}:{})});
const dataOf=(r:Row):Row=>r.data&&typeof r.data==="object"?r.data as Row:r;
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
async function list(table:string,tenant:string,branch:string){
 const key=process.env.APPWRITE_API_KEY;if(!APPWRITE_ENDPOINT||!APPWRITE_PROJECT_ID||!key)throw new Error("CONFIG");
 const all:Row[]=[];let cursor:string|undefined;
 for(let page=0;page<20;page++){
  const queries=[q("equal","tenant_id",[tenant]),q("equal","branch_id",[branch]),q("orderDesc","$createdAt"),q("limit",undefined,[500]),...(cursor?[q("cursorAfter",undefined,[cursor])]:[])];
  const response=await fetch(`${APPWRITE_ENDPOINT}/tablesdb/${DB}/tables/${table}/rows?${queries.map(x=>"queries[]="+encodeURIComponent(x)).join("&")}`,{headers:{"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":key},cache:"no-store"});
  const payload=await response.json().catch(()=>({})) as Row;if(!response.ok){const e=new Error("APPWRITE");(e as Error&{status?:number}).status=response.status;throw e;}
  const batch=Array.isArray(payload.rows)?payload.rows as Row[]:[];
  all.push(...batch);if(batch.length<500)return all;
  const next=batch[batch.length-1]?.$id;if(typeof next!=="string"||next===cursor)throw new Error("REPORT_CURSOR_INVALID");cursor=next;
 }
 throw new Error("REPORT_ROW_LIMIT_EXCEEDED");
}
export async function GET(request:Request){
 const staff=await getStaffUser("finance.read");if(!staff)return fail("لا تملك صلاحية عرض التقارير المالية.",403);
 const params=new URL(request.url).searchParams;const branch=params.get("branch_id")&&staff.branchIds.includes(params.get("branch_id")!)?params.get("branch_id")!:staff.branchIds[0];if(!branch)return fail("لا يوجد فرع متاح.",403);
 try{
  const [accountRows,journalRows,lineRows]=await Promise.all([list("finance_accounts",staff.tenantId,branch),list("finance_journals",staff.tenantId,branch),list("finance_journal_lines",staff.tenantId,branch)]);
  return NextResponse.json(buildFinancialReport({accountRows,journalRows,lineRows,branchId:branch}),{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("[finance-reports]",error);return fail("تعذّر إعداد التقارير من اليومية المحاسبية.",502);}
}

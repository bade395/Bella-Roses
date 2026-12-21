import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
import { buildBalancedJournal } from "@/features/erp/journals.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const HEADERS = "finance_journals";
const LINES = "finance_journal_lines";
type Row = Record<string, unknown>;
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
const rowData=(row:Row):Row=>row.data&&typeof row.data==="object"?row.data as Row:row;
const validId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9._-]{1,36}$/.test(v);
const query=(method:string,attribute?:string,values?:unknown[])=>JSON.stringify({method,...(attribute?{attribute}:{}),...(values?{values}:{})});
function sameOrigin(request:Request){const origin=request.headers.get("origin");return Boolean(origin&&origin===new URL(request.url).origin);}
async function db(path:string,init:RequestInit={}) {
 const key=process.env.APPWRITE_API_KEY;if(!APPWRITE_ENDPOINT||!APPWRITE_PROJECT_ID||!key)throw new Error("CONFIG");
 const response=await fetch(`${APPWRITE_ENDPOINT}${path}`,{...init,headers:{"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":key,"Content-Type":"application/json",...init.headers},cache:"no-store"});
 const payload=await response.json().catch(()=>({})) as Row;
 if(!response.ok){const e=new Error(typeof payload.message==="string"?payload.message:"APPWRITE") as Error&{status?:number};e.status=response.status;throw e;}return payload;
}
async function list(table:string,tenant:string,branch:string,extra:string[]=[]){
 const qs=[query("equal","tenant_id",[tenant]),query("equal","branch_id",[branch]),...extra,query("orderDesc","$createdAt"),query("limit",undefined,[100])];
 const result=await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(v=>"queries[]="+encodeURIComponent(v)).join("&")}`);
 return Array.isArray(result.rows)?result.rows as Row[]:[];
}
async function get(table:string,id:string){return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`);}
async function transact(operations:Row[]){
 const tx=await db("/tablesdb/transactions",{method:"POST",body:JSON.stringify({ttl:60})});const id=String(tx.$id??"");if(!id)throw new Error("TRANSACTION_CREATE_FAILED");
 try{await db(`/tablesdb/transactions/${encodeURIComponent(id)}/operations`,{method:"POST",body:JSON.stringify({operations})});await db(`/tablesdb/transactions/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({commit:true})});}
 catch(error){await db(`/tablesdb/transactions/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({rollback:true})}).catch(()=>null);throw error;}
}

export async function GET(request:Request){
 const staff=await getStaffUser("finance.read");if(!staff)return fail("لا تملك صلاحية عرض اليومية.",403);
 const requested=new URL(request.url).searchParams.get("branch_id");const branch=requested&&staff.branchIds.includes(requested)?requested:staff.branchIds[0];if(!branch)return fail("لا يوجد فرع مفعّل لحسابك.",403);
 try{
  const headers=await list(HEADERS,staff.tenantId,branch);
  const lines=await list(LINES,staff.tenantId,branch);
  return NextResponse.json({journals:headers.map(r=>({$id:r.$id,...rowData(r)})),lines:lines.map(r=>({$id:r.$id,...rowData(r)}))},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("[finance-journals] load",error);return fail("تعذّر تحميل اليومية المحاسبية.",502);}
}

export async function POST(request:Request){
 if(!sameOrigin(request))return fail("مصدر الطلب غير موثوق.",403);
 const body=await request.json().catch(()=>null) as Row|null;
 if(!body||!validId(body.branch_id)||!validId(body.idempotency_key)||!Array.isArray(body.lines))return fail("بيانات القيد غير مكتملة.");
 const staff=await getStaffUser("finance.manage");if(!staff||staff.readOnly||!staff.branchIds.includes(body.branch_id))return fail("لا تملك صلاحية إدارة مالية هذا الفرع.",403);
 try{
  let journal;
  try{journal=buildBalancedJournal({tenantId:staff.tenantId,branchId:body.branch_id,actorId:staff.id,sourceType:typeof body.source_type==="string"?body.source_type:"manual",sourceId:typeof body.source_id==="string"?body.source_id:body.idempotency_key,description:typeof body.description==="string"?body.description:"",idempotencyKey:body.idempotency_key,lines:body.lines as never});}
  catch(error){const code=error instanceof Error?error.message:"INVALID_JOURNAL";const messages:Record<string,string>={JOURNAL_NOT_BALANCED:"القيد غير متوازن؛ يجب أن يتساوى إجمالي المدين والدائن.",INVALID_JOURNAL_LINES:"القيد يحتاج إلى سطرين محاسبيين على الأقل.",INVALID_AMOUNT:"كل مبلغ يجب أن يكون عددًا صحيحًا موجبًا بالهللة.",INVALID_DIRECTION:"اتجاه السطر يجب أن يكون مدينًا أو دائنًا."};return fail(messages[code]??"بيانات القيد المحاسبي غير صالحة.");}
  try{const existing=await get(HEADERS,body.idempotency_key);const data=rowData(existing);if(data.tenant_id===staff.tenantId&&data.branch_id===body.branch_id)return NextResponse.json({id:body.idempotency_key,duplicate:true,message:"هذا القيد مسجل بالفعل."});return fail("معرّف القيد مستخدم.",409);}
  catch(error){if((error as Error&{status?:number}).status!==404)throw error;}
  const accountIds=[...new Set(journal.lines.map(line=>line.accountId))];
  if(accountIds.length<2)return fail("يجب استخدام حسابين مختلفين على الأقل.");
  for(const accountId of accountIds){const account=rowData(await get("finance_accounts",accountId));if(account.tenant_id!==staff.tenantId||account.branch_id!==body.branch_id||account.is_active!==true)return fail("أحد الحسابات غير متاح لهذا الفرع.",404);}
  const now=new Date().toISOString(),journalId=randomUUID();
  const header={tenant_id:staff.tenantId,branch_id:body.branch_id,journal_number:`GJ-${now.slice(0,10).replaceAll("-","")}-${journalId.slice(0,8).toUpperCase()}`,source_type:journal.sourceType,source_id:journal.sourceId,description:journal.description,total_debit_minor:journal.totalDebitMinor,total_credit_minor:journal.totalCreditMinor,idempotency_key:journal.idempotencyKey,created_by:staff.id};
  const operations:Row[]=[{action:"create",databaseId:DB,tableId:HEADERS,rowId:body.idempotency_key,data:header},...journal.lines.map(line=>({action:"create",databaseId:DB,tableId:LINES,rowId:randomUUID(),data:{tenant_id:staff.tenantId,branch_id:body.branch_id,journal_id:body.idempotency_key,account_id:line.accountId,direction:line.direction,amount_minor:line.amountMinor,description:line.description}}))];
  await transact(operations);
  return NextResponse.json({id:body.idempotency_key,journal_number:header.journal_number,total_debit_minor:journal.totalDebitMinor,total_credit_minor:journal.totalCreditMinor,message:"تم ترحيل القيد المتوازن بنجاح."},{status:201});
 }catch(error){console.error("[finance-journals] write",error);const status=(error as Error&{status?:number}).status;return fail("تعذّر ترحيل القيد المحاسبي.",status&&status>=400&&status<500?status:502);}
}

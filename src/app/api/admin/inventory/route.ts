import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const ITEMS = "inventory_items";
const MOVES = "inventory_movements";
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);
const bodyObject = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const rowData = (v: Record<string, unknown>) => v.data && typeof v.data === "object" ? v.data as Record<string, unknown> : v;
const q = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });

async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) { const error = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE"); (error as Error & {status?:number}).status=response.status; throw error; }
  return payload;
}
async function list(table: string, tenant: string, branch: string) {
  const queries=[q("equal","tenant_id",[tenant]),q("equal","branch_id",[branch]),q("orderDesc","$createdAt"),q("limit",undefined,[200])];
  const data=await db(`/tablesdb/${DB}/tables/${table}/rows?${queries.map(x=>"queries[]="+encodeURIComponent(x)).join("&")}`);
  return Array.isArray(data.rows)?data.rows as Record<string,unknown>[]:[];
}
async function create(table:string,data:Record<string,unknown>) {
  return db(`/tablesdb/${DB}/tables/${table}/rows`,{method:"POST",body:JSON.stringify({rowId:randomUUID(),data})});
}
async function transact(operations: Record<string, unknown>[]) {
  const tx = await db("/tablesdb/transactions", { method: "POST", body: JSON.stringify({ ttl: 60 }) });
  const id = String(tx.$id ?? "");
  if (!id) throw new Error("INVENTORY_TRANSACTION_CREATE");
  try {
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}/operations`, { method: "POST", body: JSON.stringify({ operations }) });
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ commit: true }) });
  } catch (error) {
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ rollback: true }) }).catch(() => null);
    throw error;
  }
}
async function get(table: string, id: string) {
  return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`);
}

export async function GET(request:Request) {
  const staff=await getStaffUser("inventory.read");
  if(!staff) return fail("لا تملك صلاحية عرض المخزون.",403);
  const requested=new URL(request.url).searchParams.get("branch_id");
  const branch=requested&&staff.branchIds.includes(requested)?requested:staff.branchIds[0];
  if(!branch) return fail("لا يوجد فرع مفعّل لحسابك.",403);
  try {
    const [items,movements]=await Promise.all([list(ITEMS,staff.tenantId,branch),list(MOVES,staff.tenantId,branch)]);
    return NextResponse.json({branchId:branch,items:items.map(x=>({...x,...rowData(x)})),movements:movements.map(x=>({...x,...rowData(x)}))},{headers:{"Cache-Control":"no-store"}});
  } catch(error) { console.error("[inventory] load",error); return fail("تعذّر تحميل بيانات المخزون.",502); }
}
export async function POST(request:Request) {
  const origin=request.headers.get("origin");
  if(!origin||origin!==new URL(request.url).origin) return fail("مصدر الطلب غير موثوق.",403);
  const body=bodyObject(await request.json().catch(()=>null));
  if(!body||typeof body.action!=="string") return fail("بيانات العملية غير صالحة.");
  const staff=await getStaffUser("inventory.manage");
  if(!staff||staff.readOnly) return fail("لا تملك صلاحية تعديل المخزون.",403);
  if(!validId(body.branch_id)||!staff.branchIds.includes(body.branch_id)) return fail("الفرع غير متاح لحسابك.",403);
  const branch=body.branch_id;
  try {
    if(body.action==="create_item") {
      const name=typeof body.name==="string"?body.name.trim():"";
      const unit=typeof body.unit==="string"?body.unit.trim():"";
      const sku=typeof body.sku==="string"?body.sku.trim().slice(0,48):"";
      if(!name||name.length>160||!unit||unit.length>24) return fail("اسم الصنف ووحدة القياس مطلوبان.");
      if(sku) {
        const existing=await list(ITEMS,staff.tenantId,branch);
        if(existing.some(x=>String(rowData(x).sku??"").toLowerCase()===sku.toLowerCase())) return fail("كود الصنف مستخدم بالفعل في هذا الفرع.",409);
      }
      const created=await create(ITEMS,{tenant_id:staff.tenantId,branch_id:branch,name,sku,category:typeof body.category==="string"?body.category.slice(0,80):"",unit,stock_on_hand:0,minimum_stock:Math.max(0,Number(body.minimum_stock)||0),average_cost:0,is_active:true,notes:typeof body.notes==="string"?body.notes.slice(0,1000):""});
      return NextResponse.json({item:created},{status:201});
    }
    if(body.action==="movement") {
      if(!validId(body.item_id)) return fail("صنف المخزون غير صالح.");
      const idempotencyKey=typeof body.idempotency_key==="string"?body.idempotency_key:"";
      if(!/^[A-Za-z0-9._-]{16,36}$/.test(idempotencyKey)) return fail("مفتاح حركة المخزون غير صالح.");
      const type=String(body.movement_type);
      const allowed=["opening","purchase","adjustment_in","adjustment_out","waste","usage","return"];
      if(!allowed.includes(type)) return fail("نوع حركة المخزون غير صالح.");
      const quantity=Number(body.quantity),cost=Number(body.unit_cost??0);
      if(!Number.isFinite(quantity)||quantity<=0||quantity>10000000||!Number.isFinite(cost)||cost<0||cost>100000000) return fail("الكمية أو التكلفة غير صالحة.");
      try {
        const prior=await get(MOVES,idempotencyKey), priorData=rowData(prior);
        if(prior.$id===idempotencyKey&&priorData.tenant_id===staff.tenantId&&priorData.branch_id===branch&&priorData.item_id===body.item_id) return NextResponse.json({movement:prior,stock_on_hand:priorData.balance_after,duplicate:true});
        return fail("مفتاح الحركة مستخدم مسبقًا.",409);
      } catch(error) { if((error as Error&{status?:number}).status!==404) throw error; }
      const current=await get(ITEMS,body.item_id);
      const item=rowData(current);
      if(current.$id!==body.item_id||item.tenant_id!==staff.tenantId||item.branch_id!==branch||item.is_active===false) return fail("صنف المخزون غير موجود في هذا الفرع.",404);
      const outgoing=["adjustment_out","waste","usage"].includes(type);
      const oldStock=Number(item.stock_on_hand??0), nextStock=oldStock+(outgoing?-quantity:quantity);
      if(!Number.isFinite(oldStock)||nextStock<0) return fail("الرصيد غير كافٍ لتنفيذ الصرف.",409);
      const oldCost=Number(item.average_cost??0);
      const nextCost=type==="purchase"||type==="opening" ? (oldStock+quantity)>0?((oldStock*oldCost)+(quantity*cost))/(oldStock+quantity):cost : oldCost;
      const movementData={tenant_id:staff.tenantId,branch_id:branch,item_id:body.item_id,movement_type:type,quantity,unit_cost:cost,balance_after:nextStock,reference:typeof body.reference==="string"?body.reference.slice(0,80):"",notes:typeof body.notes==="string"?body.notes.slice(0,1000):"",created_by:staff.id,occurred_at:new Date().toISOString()};
      const operations=[
        {action:"update",databaseId:DB,tableId:ITEMS,rowId:String(body.item_id),data:{stock_on_hand:nextStock,average_cost:nextCost}},
        {action:"create",databaseId:DB,tableId:MOVES,rowId:idempotencyKey,data:movementData},
      ];
      try { await transact(operations); }
      catch(error) {
        try {
          const prior=await get(MOVES,idempotencyKey), priorData=rowData(prior);
          if(prior.$id===idempotencyKey&&priorData.tenant_id===staff.tenantId&&priorData.branch_id===branch&&priorData.item_id===body.item_id) return NextResponse.json({movement:prior,stock_on_hand:priorData.balance_after,duplicate:true});
        } catch {}
        throw error;
      }
      return NextResponse.json({movement:{$id:idempotencyKey,...movementData},stock_on_hand:nextStock},{status:201});
    }
    return fail("نوع العملية غير معروف.");
  } catch(error) {
    console.error("[inventory] write",error);
    const status=(error as Error & {status?:number}).status;
    return fail(status&&status>=400&&status<500?"تعذّر حفظ العملية في قاعدة البيانات.":"حدث خطأ أثناء حفظ حركة المخزون.",status&&status>=400&&status<500?status:502);
  }
}

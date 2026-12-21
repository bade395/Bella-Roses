import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const TABLES = { suppliers: "suppliers", orders: "purchase_orders", lines: "purchase_order_items", items: "inventory_items" } as const;
type Row = Record<string, unknown>;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const object = (v: unknown): Row | null => v && typeof v === "object" && !Array.isArray(v) ? v as Row : null;
const dataOf = (v: Row): Row => v.data && typeof v.data === "object" ? v.data as Row : v;
const idOk = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);
const query = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Row;
  if (!response.ok) { const e = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE"); (e as Error & { status?: number }).status = response.status; throw e; }
  return payload;
}
async function list(table: string, tenant: string, branch: string, extra: string[] = []) {
  const qs = [query("equal", "tenant_id", [tenant]), query("equal", "branch_id", [branch]), ...extra, query("orderDesc", "$createdAt"), query("limit", undefined, [100])];
  const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(x => "queries[]=" + encodeURIComponent(x)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}
async function get(table: string, id: string) { return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`); }
async function create(table: string, id: string, data: Row) {
  return db(`/tablesdb/${DB}/tables/${table}/rows`, { method: "POST", body: JSON.stringify({ rowId: id, data }) });
}
async function remove(table: string, id: string) {
  return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`, { method: "DELETE" });
}
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }
export async function GET(request: Request) {
  const staff = await getStaffUser("procurement.read");
  if (!staff) return fail("لا تملك صلاحية عرض أوامر الشراء.", 403);
  const requested = new URL(request.url).searchParams.get("branch_id");
  const branch = requested && staff.branchIds.includes(requested) ? requested : staff.branchIds[0];
  if (!branch) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  try {
    const orderId = new URL(request.url).searchParams.get("order_id");
    if (orderId) {
      if (!idOk(orderId)) return fail("رقم أمر الشراء غير صالح.");
      const orderRow = await get(TABLES.orders, orderId), order = dataOf(orderRow);
      if (order.tenant_id !== staff.tenantId || order.branch_id !== branch) return fail("أمر الشراء غير موجود.", 404);
      const lineRows = await list(TABLES.lines, staff.tenantId, branch, [query("equal", "purchase_order_id", [orderId])]);
      return NextResponse.json({ order: { $id: orderId, ...order }, items: lineRows.map(row => ({ $id: row.$id, ...dataOf(row) })) }, { headers: { "Cache-Control": "no-store" } });
    }
    const [orders, suppliers] = await Promise.all([list(TABLES.orders, staff.tenantId, branch), list(TABLES.suppliers, staff.tenantId, branch)]);
    const supplierNames = new Map(suppliers.map(row => { const d = dataOf(row); return [String(row.$id), String(d.name ?? "")]; }));
    return NextResponse.json({ branchId: branch, orders: orders.map(row => { const d = dataOf(row); return { $id: row.$id, ...d, supplier_name: supplierNames.get(String(d.supplier_id)) ?? "مورد غير معروف" }; }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { console.error("[procurement-orders] list", error); return fail("تعذّر تحميل أوامر الشراء.", 502); }
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = object(await request.json().catch(() => null));
  if (!body || !idOk(body.branch_id) || !idOk(body.supplier_id) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) return fail("بيانات أمر الشراء غير مكتملة.");
  const staff = await getStaffUser("procurement.manage");
  if (!staff || staff.readOnly) return fail("لا تملك صلاحية إنشاء أوامر الشراء.", 403);
  const branch = body.branch_id;
  if (!staff.branchIds.includes(branch)) return fail("الفرع غير متاح لحسابك.", 403);
  try {
    const supplierRow = await get(TABLES.suppliers, body.supplier_id);
    const supplier = dataOf(supplierRow);
    if (supplier.tenant_id !== staff.tenantId || supplier.branch_id !== branch || supplier.is_active === false) return fail("المورد غير موجود أو غير نشط في هذا الفرع.", 404);
    const inventoryRows = await list(TABLES.items, staff.tenantId, branch);
    const inventory = new Map(inventoryRows.map(row => [String(row.$id), dataOf(row)]));
    const seen = new Set<string>();
    const lines = body.items.map((raw: unknown) => {
      const line = object(raw);
      if (!line || !idOk(line.inventory_item_id) || seen.has(line.inventory_item_id)) throw new Error("INVALID_LINES");
      seen.add(line.inventory_item_id);
      const item = inventory.get(line.inventory_item_id);
      if (!item || item.is_active === false) throw new Error("ITEM_NOT_FOUND");
      const quantity = Number(line.quantity);
      const unitCost = Number(line.unit_cost);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000000 || !Number.isFinite(unitCost) || unitCost < 0 || unitCost > 100000000) throw new Error("INVALID_LINES");
      const roundedCost = Math.round(unitCost * 100) / 100;
      return { inventory_item_id: line.inventory_item_id, item_name_snapshot: String(item.name ?? "صنف").slice(0, 160), unit_snapshot: String(item.unit ?? "وحدة").slice(0, 24), quantity_ordered: quantity, quantity_received: 0, unit_cost: roundedCost, line_total: Math.round(quantity * roundedCost * 100) / 100 };
    });
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.line_total, 0) * 100) / 100;
    const taxRate = body.tax_rate === undefined ? 0 : Number(body.tax_rate);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return fail("نسبة الضريبة غير صالحة.");
    const tax = Math.round(subtotal * taxRate) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;
    const orderId = randomUUID();
    const orderNumber = `PO-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${orderId.slice(0,8).toUpperCase()}`;
    const orderData: Row = { tenant_id: staff.tenantId, branch_id: branch, supplier_id: body.supplier_id, order_number: orderNumber, status: "draft", subtotal, tax, total, notes: typeof body.notes === "string" ? body.notes.trim().slice(0,2000) : "", created_by: staff.id, expected_at: typeof body.expected_at === "string" && !Number.isNaN(Date.parse(body.expected_at)) ? new Date(body.expected_at).toISOString() : null };
    const createdLines: string[] = [];
    let headerCreated = false;
    try {
      await create(TABLES.orders, orderId, orderData); headerCreated = true;
      for (const line of lines) { const lineId = randomUUID(); await create(TABLES.lines, lineId, { tenant_id: staff.tenantId, branch_id: branch, purchase_order_id: orderId, ...line }); createdLines.push(lineId); }
    } catch (error) {
      await Promise.all(createdLines.map(id => remove(TABLES.lines, id).catch(() => null)));
      if (headerCreated) await remove(TABLES.orders, orderId).catch(() => null);
      throw error;
    }
    return NextResponse.json({ order: { $id: orderId, ...orderData, supplier_name: String(supplier.name ?? ""), items: lines }, message: "تم حفظ أمر الشراء كمسودة." }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_LINES") return fail("تحقق من الأصناف والكميات والأسعار في أمر الشراء.");
    if (error instanceof Error && error.message === "ITEM_NOT_FOUND") return fail("أحد الأصناف غير موجود أو غير نشط في هذا الفرع.", 404);
    console.error("[procurement-orders] create", error);
    const status = (error as Error & { status?: number }).status;
    return fail("تعذّر حفظ أمر الشراء.", status && status >= 400 && status < 500 ? status : 502);
  }
}

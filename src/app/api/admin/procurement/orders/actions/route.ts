import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
import { buildSourcePosting } from "@/features/erp/posting.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const T = { orders: "purchase_orders", lines: "purchase_order_items", items: "inventory_items", movements: "inventory_movements", receipts: "goods_receipts" } as const;
type Row = Record<string, unknown>;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const obj = (v: unknown): Row | null => v && typeof v === "object" && !Array.isArray(v) ? v as Row : null;
const dataOf = (v: Row): Row => v.data && typeof v.data === "object" ? v.data as Row : v;
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);
const q = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", "X-Appwrite-Response-Format": "1.8.0", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Row;
  if (!response.ok) { const e = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE"); (e as Error & { status?: number }).status = response.status; throw e; }
  return payload;
}
async function get(table: string, id: string) { return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`); }
async function list(table: string, tenant: string, branch: string, orderId: string) {
  const queries = [q("equal", "tenant_id", [tenant]), q("equal", "branch_id", [branch]), q("equal", "purchase_order_id", [orderId]), q("limit", undefined, [100])];
  const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${queries.map(x => "queries[]=" + encodeURIComponent(x)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}
async function listBranch(table: string, tenant: string, branch: string) {
  const queries = [q("equal", "tenant_id", [tenant]), q("equal", "branch_id", [branch]), q("limit", undefined, [200])];
  const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${queries.map(x => "queries[]=" + encodeURIComponent(x)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}
async function transact(operations: Row[]) {
  const tx = await db("/tablesdb/transactions", { method: "POST", body: JSON.stringify({ ttl: 60 }) });
  const id = String(tx.$id ?? "");
  if (!id) throw new Error("TRANSACTION_CREATE_FAILED");
  try {
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}/operations`, { method: "POST", body: JSON.stringify({ operations }) });
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ commit: true }) });
  } catch (error) {
    await db(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ rollback: true }) }).catch(() => null);
    throw error;
  }
}
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }

export async function GET(request: Request) {
  const staff = await getStaffUser("procurement.read");
  if (!staff) return fail("لا تملك صلاحية عرض أوامر الشراء.", 403);
  const url = new URL(request.url), orderId = url.searchParams.get("order_id"), branch = url.searchParams.get("branch_id");
  const branchId = branch && staff.branchIds.includes(branch) ? branch : staff.branchIds[0];
  if (!branchId) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  if (!orderId || !validId(orderId)) return fail("رقم أمر الشراء غير صالح.");
  try {
    const orderRow = await get(T.orders, orderId), order = dataOf(orderRow);
    if (order.tenant_id !== staff.tenantId || order.branch_id !== branchId) return fail("أمر الشراء غير موجود.", 404);
    const lines = await list(T.lines, staff.tenantId, branchId, orderId);
    return NextResponse.json({ order: { $id: orderId, ...order }, items: lines.map(row => ({ $id: row.$id, ...dataOf(row) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { console.error("[procurement-order-detail]", error); return fail("تعذّر تحميل تفاصيل أمر الشراء.", 502); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = obj(await request.json().catch(() => null));
  if (!body || !validId(body.branch_id) || !validId(body.order_id) || !["approve", "receive"].includes(String(body.action)) || (body.action === "receive" && !validId(body.receipt_id))) return fail("بيانات العملية غير صالحة.");
  const staff = await getStaffUser("procurement.manage");
  if (!staff || staff.readOnly || !staff.branchIds.includes(body.branch_id)) return fail("لا تملك صلاحية تنفيذ العملية على هذا الفرع.", 403);
  try {
    const orderRow = await get(T.orders, body.order_id), order = dataOf(orderRow);
    if (order.tenant_id !== staff.tenantId || order.branch_id !== body.branch_id) return fail("أمر الشراء غير موجود في هذا الفرع.", 404);
    if (body.action === "approve") {
      if (order.status !== "draft") return fail("لا يمكن اعتماد أمر إلا إذا كان مسودة.", 409);
      await transact([{ action: "update", databaseId: DB, tableId: T.orders, rowId: String(body.order_id), data: { status: "approved", approved_by: staff.id, approved_at: new Date().toISOString() } }]);
      return NextResponse.json({ message: "تم اعتماد أمر الشراء." });
    }
    if (order.status !== "approved" && order.status !== "partially_received") return fail("اعتمد أمر الشراء قبل تسجيل الاستلام.", 409);
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 25) return fail("أدخل كميات الأصناف المستلمة.");
    const receiptId = String(body.receipt_id);
    try {
      const priorReceipt = await get(T.receipts, receiptId);
      const prior = dataOf(priorReceipt);
      if (prior.tenant_id === staff.tenantId && prior.branch_id === body.branch_id && prior.purchase_order_id === body.order_id && prior.status === "posted") return NextResponse.json({ receipt_id: receiptId, status: "already_posted", message: "سند الاستلام مسجل بالفعل؛ لم تتم إضافة الكميات مرة أخرى." });
      return fail("معرّف سند الاستلام مستخدم مسبقًا.", 409);
    } catch (error) { if ((error as Error & { status?: number }).status !== 404) throw error; }
    const [lineRows, inventoryRows] = await Promise.all([
      list(T.lines, staff.tenantId, String(body.branch_id), String(body.order_id)),
      db(`/tablesdb/${DB}/tables/inventory_items/rows?${[q("equal","tenant_id",[staff.tenantId]),q("equal","branch_id",[body.branch_id]),q("limit",undefined,[200])].map(x=>"queries[]="+encodeURIComponent(x)).join("&")}`)
    ]);
    const lines = new Map(lineRows.map(row => [String(row.$id), dataOf(row)]));
    const inventory = new Map((Array.isArray(inventoryRows.rows) ? inventoryRows.rows as Row[] : []).map(row => [String(row.$id), dataOf(row)]));
    const seen = new Set<string>(), operations: Row[] = [], now = new Date().toISOString();
    let receiptTotal = 0, hasRemaining = false;
    for (const raw of body.items) {
      const entry = obj(raw);
      if (!entry || !validId(entry.line_id) || seen.has(entry.line_id)) return fail("أحد بنود الاستلام غير صالح.");
      seen.add(entry.line_id);
      const line = lines.get(entry.line_id);
      if (!line) return fail("بند الشراء غير موجود.", 404);
      const received = Number(entry.quantity);
      const ordered = Number(line.quantity_ordered), already = Number(line.quantity_received ?? 0), remaining = ordered - already;
      if (!Number.isFinite(received) || received <= 0 || received > remaining + 1e-8) return fail(`الكمية المستلمة تتجاوز المتبقي للصنف ${line.item_name_snapshot}.`, 409);
      const itemId = String(line.inventory_item_id), item = inventory.get(itemId);
      if (!item) return fail("أحد أصناف المخزون غير موجود.", 404);
      const oldStock = Number(item.stock_on_hand ?? 0), oldCost = Number(item.average_cost ?? 0), unitCost = Number(line.unit_cost ?? 0);
      const newStock = oldStock + received;
      const newAverage = newStock > 0 ? ((oldStock * oldCost) + (received * unitCost)) / newStock : unitCost;
      const newReceived = already + received;
      if (newReceived + 1e-8 < ordered) hasRemaining = true;
      receiptTotal += received * unitCost;
      operations.push({ action: "update", databaseId: DB, tableId: T.lines, rowId: entry.line_id, data: { quantity_received: newReceived } });
      operations.push({ action: "update", databaseId: DB, tableId: T.items, rowId: itemId, data: { stock_on_hand: newStock, average_cost: Math.round(newAverage * 10000) / 10000 } });
      operations.push({ action: "create", databaseId: DB, tableId: T.movements, rowId: randomUUID(), data: { tenant_id: staff.tenantId, branch_id: body.branch_id, item_id: itemId, movement_type: "purchase", quantity: received, unit_cost: unitCost, balance_after: newStock, reference: String(order.order_number ?? body.order_id).slice(0,80), notes: "استلام أمر شراء", created_by: staff.id, occurred_at: now } });
    }
    for (const [id, line] of lines) {
      const delta = Number(line.quantity_ordered) - Number(line.quantity_received ?? 0);
      const receivedNow = (body.items as Row[]).some(x => x.line_id === id);
      if (delta > 1e-8 && !receivedNow) hasRemaining = true;
    }
    operations.push({ action: "create", databaseId: DB, tableId: T.receipts, rowId: receiptId, data: { tenant_id: staff.tenantId, branch_id: body.branch_id, purchase_order_id: body.order_id, receipt_number: `GR-${now.slice(0,10).replaceAll("-","")}-${receiptId.slice(0,8).toUpperCase()}`, status: "posted", received_by: staff.id, received_at: now, notes: typeof body.notes === "string" ? body.notes.trim().slice(0,2000) : "" } });
    operations.push({ action: "update", databaseId: DB, tableId: T.orders, rowId: String(body.order_id), data: { status: hasRemaining ? "partially_received" : "received", received_at: hasRemaining ? null : now } });
    if (receiptTotal > 0) {
      const [mappingRows, accountRows] = await Promise.all([
        listBranch("finance_posting_mappings", staff.tenantId, String(body.branch_id)),
        listBranch("finance_accounts", staff.tenantId, String(body.branch_id)),
      ]);
      const mappings = new Map(mappingRows.map(raw => { const d = dataOf(raw); return [String(d.mapping_key), String(d.account_id)] as const; }));
      const inventoryAccountId = mappings.get("purchase_inventory");
      const payableAccountId = mappings.get("purchase_payable");
      const accounts = new Map(accountRows.map(raw => [String(raw.$id), dataOf(raw)]));
      const inventoryAccount = inventoryAccountId ? accounts.get(inventoryAccountId) : undefined;
      const payableAccount = payableAccountId ? accounts.get(payableAccountId) : undefined;
      if (!inventoryAccount || inventoryAccount.is_active !== true || inventoryAccount.account_type !== "inventory_asset" ||
          !payableAccount || payableAccount.is_active !== true || payableAccount.account_type !== "payable") {
        return fail("لا يمكن اعتماد استلام المشتريات قبل ضبط حساب أصل المخزون وحساب الموردين من إعدادات الترحيل المحاسبي لهذا الفرع.", 409);
      }
      const sourcePosting = buildSourcePosting({
        sourceType: "purchase_receipt", sourceId: receiptId, amountMinor: Math.round(receiptTotal * 100),
        inventoryAccountId, payableAccountId,
      });
      const journalId = randomUUID();
      const journalNumber = `GJ-${now.slice(0,10).replaceAll("-","")}-${journalId.slice(0,8).toUpperCase()}`;
      operations.push({ action: "create", databaseId: DB, tableId: "finance_journals", rowId: journalId, data: {
        tenant_id: staff.tenantId, branch_id: body.branch_id, journal_number: journalNumber,
        source_type: sourcePosting.sourceType, source_id: receiptId, description: sourcePosting.description,
        total_debit_minor: sourcePosting.amountMinor, total_credit_minor: sourcePosting.amountMinor,
        idempotency_key: `receipt_${receiptId}`, created_by: staff.id,
      } });
      for (const line of sourcePosting.lines) operations.push({ action: "create", databaseId: DB, tableId: "finance_journal_lines", rowId: randomUUID(), data: {
        tenant_id: staff.tenantId, branch_id: body.branch_id, journal_id: journalId,
        account_id: line.accountId, direction: line.direction, amount_minor: line.amountMinor,
        description: sourcePosting.description,
      } });
    }
    await transact(operations);
    return NextResponse.json({ receipt_id: receiptId, receipt_total: Math.round(receiptTotal * 100) / 100, status: hasRemaining ? "partially_received" : "received", message: "تم تسجيل الاستلام وترحيل الكميات للمخزون بحركة واحدة ذرّية." }, { status: 201 });
  } catch (error) {
    console.error("[procurement-receive]", error);
    const status = (error as Error & { status?: number }).status;
    return fail("تعذّر تنفيذ العملية. لم يتم تأكيد أي ترحيل للمخزون.", status && status >= 400 && status < 500 ? status : 502);
  }
}

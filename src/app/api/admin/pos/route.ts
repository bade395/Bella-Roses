import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const TABLE = { shifts: "pos_shifts", invoices: "pos_invoices", items: "pos_invoice_items", products: "products", categories: "categories" } as const;

function fail(message: string, status = 400) { return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } }); }
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }
function validId(value: unknown): value is string { return typeof value === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(value); }
function rowData(value: Record<string, unknown>) { return value.data && typeof value.data === "object" ? value.data as Record<string, unknown> : value; }
function query(method: string, attribute?: string, values?: unknown[]) { return JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) }); }

async function appwrite(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    ...init,
    headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = new Error("APPWRITE");
    (error as Error & { status?: number; detail?: string }).status = response.status;
    (error as Error & { detail?: string }).detail = typeof payload.message === "string" ? payload.message : "";
    throw error;
  }
  return payload;
}
function rows(payload: Record<string, unknown>) { return Array.isArray(payload.rows) ? payload.rows as Record<string, unknown>[] : []; }
async function list(table: string, tenantId: string, branchId?: string, extra: string[] = []) {
  const qs = [query("equal", "tenant_id", [tenantId]), ...(branchId ? [query("equal", "branch_id", [branchId])] : []), ...extra, query("orderDesc", "$createdAt"), query("limit", undefined, [100])];
  return rows(await appwrite(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`));
}
async function getRow(table: string, id: string) { return appwrite(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`); }
async function createRow(table: string, data: Record<string, unknown>) {
  return appwrite(`/tablesdb/${DB}/tables/${table}/rows`, { method: "POST", body: JSON.stringify({ rowId: randomUUID(), data }) });
}
function parseBody(value: unknown): Record<string, unknown> | null { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }

export async function GET(request: Request) {
  const staff = await getStaffUser("pos.use");
  if (!staff) return fail("لا تملك صلاحية استخدام نقطة البيع.", 403);
  const requestedBranch = new URL(request.url).searchParams.get("branch_id");
  const branchId = requestedBranch && staff.branchIds.includes(requestedBranch) ? requestedBranch : staff.branchIds[0];
  if (!branchId) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  try {
    const [productsPayload, categoriesPayload, shifts, invoices] = await Promise.all([
      appwrite(`/tablesdb/${DB}/tables/products/rows?${[query("equal", "tenant_id", [staff.tenantId]), query("limit", undefined, [100])].map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`),
      appwrite(`/tablesdb/${DB}/tables/categories/rows?${[query("equal", "tenant_id", [staff.tenantId]), query("limit", undefined, [100])].map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`),
      list(TABLE.shifts, staff.tenantId, branchId),
      list(TABLE.invoices, staff.tenantId, branchId),
    ]);
    const normalize = (value: Record<string, unknown>) => ({ ...value, ...rowData(value) });
    const products = rows(productsPayload).map(normalize).filter(p => p.is_available !== false);
    const categories = rows(categoriesPayload).map(normalize).filter(c => c.is_active !== false);
    return NextResponse.json({
      branchId, products, categories,
      shift: shifts.map(normalize).find(s => s.status === "open" && s.branch_id === branchId) ?? null,
      shifts: shifts.map(normalize), invoices: invoices.map(normalize),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[pos] load failed", error instanceof Error ? error.message : "unknown");
    return fail("تعذّر تحميل بيانات نقطة البيع.", 502);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = parseBody(await request.json().catch(() => null));
  if (!body || typeof body.action !== "string") return fail("بيانات العملية غير صالحة.");
  const permission = body.action === "invoice" ? "pos.use" : body.action === "close_shift" ? "pos.close_shift" : "pos.use";
  const staff = await getStaffUser(permission);
  if (!staff || staff.readOnly) return fail("لا تملك صلاحية تنفيذ هذه العملية.", 403);
  const branchId = body.branch_id;
  if (!validId(branchId) || !staff.branchIds.includes(branchId)) return fail("الفرع غير متاح لحسابك.", 403);
  try {
    if (body.action === "open_shift") {
      const openingCash = Number(body.opening_cash);
      if (!Number.isFinite(openingCash) || openingCash < 0 || openingCash > 100000000) return fail("رصيد افتتاح الصندوق غير صالح.");
      const current = await list(TABLE.shifts, staff.tenantId, branchId, [query("equal", "status", ["open"])]);
      if (current.some(r => rowData(r).status === "open")) return fail("يوجد وردية مفتوحة بالفعل لهذا الفرع.", 409);
      const created = await createRow(TABLE.shifts, {
        tenant_id: staff.tenantId, branch_id: branchId, cashier_id: staff.id,
        status: "open", opening_cash: openingCash, opened_at: new Date().toISOString(),
        notes: typeof body.notes === "string" ? body.notes.slice(0, 500) : "",
      });
      return NextResponse.json({ shift: created }, { status: 201 });
    }

    if (body.action === "close_shift") {
      if (!validId(body.shift_id)) return fail("رقم الوردية غير صالح.");
      const current = await getRow(TABLE.shifts, body.shift_id);
      const shift = rowData(current);
      if (current.$id !== body.shift_id || shift.tenant_id !== staff.tenantId || shift.branch_id !== branchId || shift.status !== "open") return fail("الوردية غير موجودة أو مغلقة بالفعل.", 404);
      const shiftInvoices = await list(TABLE.invoices, staff.tenantId, branchId, [query("equal", "shift_id", [body.shift_id]), query("equal", "status", ["paid"])]);
      const cashSales = shiftInvoices.reduce((sum, invoice) => {
        const data = rowData(invoice);
        return data.payment_method === "cash" || data.payment_method === "mixed" ? sum + Number(data.paid_amount ?? 0) : sum;
      }, 0);
      const expected = Number(shift.opening_cash ?? 0) + cashSales;
      const closing = Number(body.closing_cash);
      if (!Number.isFinite(closing) || closing < 0 || closing > 100000000) return fail("رصيد الإغلاق غير صالح.");
      const updated = await appwrite(`/tablesdb/${DB}/tables/${TABLE.shifts}/rows/${encodeURIComponent(body.shift_id)}`, {
        method: "PATCH", body: JSON.stringify({ data: { status: "closed", closing_cash: closing, expected_cash: expected, difference: closing - expected, closed_at: new Date().toISOString() } }),
      });
      return NextResponse.json({ shift: updated });
    }

    if (body.action === "invoice") {
      if (!validId(body.shift_id) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return fail("أضف أصنافًا صحيحة للفاتورة.");
      const shiftResponse = await getRow(TABLE.shifts, body.shift_id);
      const shift = rowData(shiftResponse);
      if (shiftResponse.$id !== body.shift_id || shift.tenant_id !== staff.tenantId || shift.branch_id !== branchId || shift.status !== "open") return fail("افتح وردية قبل تسجيل الفواتير.", 409);
      const normalized: Array<Record<string, unknown>> = [];
      for (const raw of body.items) {
        const item = parseBody(raw);
        if (!item || !validId(item.product_id)) return fail("أحد أصناف الفاتورة غير صالح.");
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) return fail("كمية أحد الأصناف غير صالحة.");
        const productResponse = await getRow(TABLE.products, item.product_id);
        const product = rowData(productResponse);
        if (productResponse.$id !== item.product_id || product.tenant_id !== staff.tenantId || product.is_available === false) return fail("أحد الأصناف غير متاح للبيع.", 422);
        const price = Number(product.price);
        if (!Number.isFinite(price) || price < 0) return fail("سعر أحد الأصناف غير صالح.");
        normalized.push({ product_id: item.product_id, product_name_ar: String(product.name_ar ?? "صنف").slice(0,160), product_name_en: String(product.name_en ?? "").slice(0,160), unit_price: price, quantity, line_total: Math.round(price * quantity * 100) / 100 });
      }
      const subtotal = Math.round(normalized.reduce((sum, item) => sum + Number(item.line_total), 0) * 100) / 100;
      const discount = Number(body.discount ?? 0);
      if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) return fail("قيمة الخصم غير صالحة.");
      const tax = 0;
      const total = Math.round((subtotal - discount + tax) * 100) / 100;
      const paymentMethod = body.payment_method;
      if (!["cash", "card", "transfer"].includes(String(paymentMethod))) return fail("طريقة الدفع غير مدعومة.");
      const paidAmount = Number(body.paid_amount);
      if (!Number.isFinite(paidAmount) || paidAmount < total || paidAmount > 100000000) return fail("المبلغ المدفوع أقل من إجمالي الفاتورة أو غير صالح.");
      const invoiceNumber = `BR-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${randomUUID().slice(0,8).toUpperCase()}`;
      const invoice = await createRow(TABLE.invoices, {
        tenant_id: staff.tenantId, branch_id: branchId, shift_id: body.shift_id, invoice_number: invoiceNumber,
        cashier_id: staff.id, status: "paid", payment_method: paymentMethod, subtotal, discount, tax, total,
        paid_amount: paidAmount, change_amount: Math.round((paidAmount - total) * 100) / 100,
        notes: typeof body.notes === "string" ? body.notes.slice(0,500) : "", issued_at: new Date().toISOString(),
      });
      const invoiceId = String(invoice.$id ?? "");
      if (!validId(invoiceId)) throw new Error("INVOICE_ID");
      for (const item of normalized) await createRow(TABLE.items, { tenant_id: staff.tenantId, branch_id: branchId, invoice_id: invoiceId, ...item });
      return NextResponse.json({ invoice, items: normalized }, { status: 201 });
    }
    return fail("نوع العملية غير معروف.");
  } catch (error) {
    console.error("[pos] operation failed", error instanceof Error ? error.message : "unknown");
    const status = (error as Error & { status?: number }).status;
    return fail(status === 401 || status === 403 ? "مفتاح قاعدة البيانات لا يملك الصلاحيات المطلوبة." : "تعذّر حفظ العملية. راجع الاتصال بقاعدة البيانات.", status && status >= 400 && status < 500 ? status : 502);
  }
}

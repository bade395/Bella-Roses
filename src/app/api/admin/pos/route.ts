import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
import { buildSourcePosting } from "@/features/erp/posting.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const TABLE = { shifts: "pos_shifts", invoices: "pos_invoices", items: "pos_invoice_items", products: "products", categories: "categories", recipes: "menu_recipes", inventory: "inventory_items", movements: "inventory_movements" } as const;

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
async function list(table: string, tenantId: string, branchId?: string, extra: string[] = [], limit = 100) {
  const qs = [query("equal", "tenant_id", [tenantId]), ...(branchId ? [query("equal", "branch_id", [branchId])] : []), ...extra, query("orderDesc", "$createdAt"), query("limit", undefined, [limit])];
  return rows(await appwrite(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`));
}
async function getRow(table: string, id: string) { return appwrite(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`); }
async function createRow(table: string, data: Record<string, unknown>) {
  return appwrite(`/tablesdb/${DB}/tables/${table}/rows`, { method: "POST", body: JSON.stringify({ rowId: randomUUID(), data }) });
}
async function transact(operations: Array<Record<string, unknown>>) {
  const transaction = await appwrite("/tablesdb/transactions", { method: "POST", body: JSON.stringify({ ttl: 60 }) });
  const id = String(transaction.$id ?? "");
  if (!id) throw new Error("POS_TRANSACTION_CREATE");
  try {
    await appwrite(`/tablesdb/transactions/${encodeURIComponent(id)}/operations`, { method: "POST", body: JSON.stringify({ operations }) });
    await appwrite(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ commit: true }) });
  } catch (error) {
    await appwrite(`/tablesdb/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ rollback: true }) }).catch(() => null);
    throw error;
  }
}
async function rowsByInvoice(tenantId: string, branchId: string, invoiceId: string) {
  return list(TABLE.items, tenantId, branchId, [query("equal", "invoice_id", [invoiceId])], 100);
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
      const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key : "";
      if (!/^[A-Za-z0-9._-]{16,64}$/.test(idempotencyKey)) return fail("مفتاح الفاتورة غير صالح. أعد المحاولة من شاشة الكاشير.");
      const prior = await list(TABLE.invoices, staff.tenantId, branchId, [query("equal", "idempotency_key", [idempotencyKey])], 2);
      if (prior.length) {
        const existing = prior[0];
        const existingItems = await rowsByInvoice(staff.tenantId, branchId, String(existing.$id));
        return NextResponse.json({ invoice: { ...existing, ...rowData(existing) }, items: existingItems.map(row => ({ ...row, ...rowData(row) })), duplicate: true });
      }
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

      const invoiceId = randomUUID();
      const invoiceNumber = `BR-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${invoiceId.slice(0,8).toUpperCase()}`;
      const issuedAt = new Date().toISOString();
      const invoiceData = {
        tenant_id: staff.tenantId, branch_id: branchId, shift_id: body.shift_id, invoice_number: invoiceNumber,
        cashier_id: staff.id, status: "paid", payment_method: paymentMethod, subtotal, discount, tax, total,
        paid_amount: paidAmount, change_amount: Math.round((paidAmount - total) * 100) / 100,
        idempotency_key: idempotencyKey,
        notes: typeof body.notes === "string" ? body.notes.slice(0,500) : "", issued_at: issuedAt,
      };
      const operations: Array<Record<string, unknown>> = [
        { action: "create", databaseId: DB, tableId: TABLE.invoices, rowId: invoiceId, data: invoiceData },
      ];
      if (total > 0) {
        // Automatic double-entry posting is part of the same transaction as the sale and stock usage.
        const [postingMappings, financeAccounts] = await Promise.all([
          list("finance_posting_mappings", staff.tenantId, branchId, [], 100),
          list("finance_accounts", staff.tenantId, branchId, [], 200),
        ]);
        const mappingByKey = new Map(postingMappings.map(raw => { const d = rowData(raw); return [String(d.mapping_key), String(d.account_id)] as const; }));
        const paymentMappingKey = paymentMethod === "cash" ? "pos_cash" : paymentMethod === "card" ? "pos_card" : "pos_transfer";
        const paymentAccountId = mappingByKey.get(paymentMappingKey);
        const revenueAccountId = mappingByKey.get("pos_revenue");
        const accountById = new Map(financeAccounts.map(raw => [String(raw.$id), rowData(raw)]));
        const paymentAccount = paymentAccountId ? accountById.get(paymentAccountId) : undefined;
        const revenueAccount = revenueAccountId ? accountById.get(revenueAccountId) : undefined;
        const expectedPaymentType = paymentMethod === "cash" ? "cash" : paymentMethod === "card" ? "card_clearing" : "bank";
        if (!paymentAccount || paymentAccount.is_active !== true || paymentAccount.account_type !== expectedPaymentType ||
            !revenueAccount || revenueAccount.is_active !== true || revenueAccount.account_type !== "revenue") {
          return fail("لا يمكن إتمام البيع قبل ضبط حساب وسيلة الدفع وحساب إيرادات المبيعات من إعدادات الترحيل المحاسبي لهذا الفرع.", 409);
        }
        const sourcePosting = buildSourcePosting({
          sourceType: "pos_sale", sourceId: invoiceId, amountMinor: Math.round(total * 100),
          paymentAccountId, revenueAccountId,
        });
        const journalId = randomUUID();
        const journalNumber = `GJ-${issuedAt.slice(0,10).replaceAll("-","")}-${journalId.slice(0,8).toUpperCase()}`;
        const journalIdempotencyKey = `pos_${invoiceId}`;
        operations.push({ action: "create", databaseId: DB, tableId: "finance_journals", rowId: journalId, data: {
          tenant_id: staff.tenantId, branch_id: branchId, journal_number: journalNumber,
          source_type: sourcePosting.sourceType, source_id: invoiceId, description: sourcePosting.description,
          total_debit_minor: sourcePosting.amountMinor, total_credit_minor: sourcePosting.amountMinor,
          idempotency_key: journalIdempotencyKey, created_by: staff.id,
        } });
        for (const line of sourcePosting.lines) operations.push({ action: "create", databaseId: DB, tableId: "finance_journal_lines", rowId: randomUUID(), data: {
          tenant_id: staff.tenantId, branch_id: branchId, journal_id: journalId,
          account_id: line.accountId, direction: line.direction, amount_minor: line.amountMinor,
          description: sourcePosting.description,
        } });
  
      }
      const invoiceItems = normalized.map(item => ({ tenant_id: staff.tenantId, branch_id: branchId, invoice_id: invoiceId, ...item }));
      for (const item of invoiceItems) operations.push({ action: "create", databaseId: DB, tableId: TABLE.items, rowId: randomUUID(), data: item });

      const [recipeRows, inventoryRows] = await Promise.all([
        list(TABLE.recipes, staff.tenantId, branchId, [query("equal", "is_active", [true])], 500),
        list(TABLE.inventory, staff.tenantId, branchId, [query("equal", "is_active", [true])], 500),
      ]);
      const recipeMap = new Map<string, Array<Record<string, unknown>>>();
      for (const raw of recipeRows) {
        const recipe = rowData(raw);
        if (recipe.is_active !== true || !validId(recipe.product_id) || !validId(recipe.inventory_item_id)) continue;
        const lines = recipeMap.get(recipe.product_id) ?? [];
        lines.push(recipe); recipeMap.set(recipe.product_id, lines);
      }
      const stockMap = new Map(inventoryRows.map(raw => [String(raw.$id), { data: rowData(raw) }]));
      const consumption = new Map<string, number>();
      for (const sold of normalized) {
        for (const ingredient of recipeMap.get(String(sold.product_id)) ?? []) {
          const itemId = String(ingredient.inventory_item_id);
          const needed = Number(ingredient.quantity) * Number(sold.quantity);
          if (!Number.isFinite(needed) || needed <= 0) return fail("توجد كمية مكون غير صالحة في وصفة أحد المنتجات.");
          consumption.set(itemId, (consumption.get(itemId) ?? 0) + needed);
        }
      }
      for (const [itemId, needed] of consumption) {
        const stock = stockMap.get(itemId);
        if (!stock || stock.data.tenant_id !== staff.tenantId || stock.data.branch_id !== branchId || stock.data.is_active === false) return fail("أحد مكونات الوصفة غير موجود في مخزون هذا الفرع.", 409);
        const onHand = Number(stock.data.stock_on_hand ?? 0);
        const unitCost = Number(stock.data.average_cost ?? 0);
        if (!Number.isFinite(onHand) || !Number.isFinite(unitCost) || unitCost < 0) return fail("بيانات رصيد أحد مكونات المخزون غير صالحة.", 409);
        if (onHand + 1e-9 < needed) return fail(`المخزون غير كافٍ للمكون: ${String(stock.data.name ?? "مكون")}. المتاح ${onHand} والمطلوب ${needed}.`, 409);
        const balanceAfter = Math.round((onHand - needed) * 1e6) / 1e6;
        operations.push({ action: "update", databaseId: DB, tableId: TABLE.inventory, rowId: itemId, data: { stock_on_hand: balanceAfter } });
        operations.push({
          action: "create", databaseId: DB, tableId: TABLE.movements, rowId: randomUUID(),
          data: { tenant_id: staff.tenantId, branch_id: branchId, item_id: itemId, movement_type: "usage", quantity: needed, unit_cost: unitCost, balance_after: balanceAfter, reference: invoiceNumber, notes: `استهلاك وصفة من فاتورة POS ${invoiceNumber}`, created_by: staff.id, occurred_at: issuedAt },
        });
      }
      if (operations.length > 100) return fail("الفاتورة تحتوي على عدد مكونات كبير. قسّمها إلى فواتير أصغر.");
      try {
        await transact(operations);
      } catch (error) {
        const retry = await list(TABLE.invoices, staff.tenantId, branchId, [query("equal", "idempotency_key", [idempotencyKey])], 2).catch(() => []);
        if (retry.length) {
          const existing = retry[0];
          const existingItems = await rowsByInvoice(staff.tenantId, branchId, String(existing.$id));
          return NextResponse.json({ invoice: { ...existing, ...rowData(existing) }, items: existingItems.map(row => ({ ...row, ...rowData(row) })), duplicate: true });
        }
        throw error;
      }
      return NextResponse.json({ invoice: { $id: invoiceId, ...invoiceData }, items: invoiceItems, inventory_consumption: [...consumption.entries()].map(([item_id, quantity]) => ({ item_id, quantity })) }, { status: 201 });
    }
    return fail("نوع العملية غير معروف.");
  } catch (error) {
    console.error("[pos] operation failed", error instanceof Error ? error.message : "unknown");
    const status = (error as Error & { status?: number }).status;
    return fail(status === 401 || status === 403 ? "مفتاح قاعدة البيانات لا يملك الصلاحيات المطلوبة." : "تعذّر حفظ العملية. راجع الاتصال بقاعدة البيانات.", status && status >= 400 && status < 500 ? status : 502);
  }
}

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const T = { accounts: "finance_accounts", categories: "finance_categories", ledger: "finance_ledger" } as const;
type Row = Record<string, unknown>;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const rowData = (row: Row): Row => row.data && typeof row.data === "object" ? row.data as Row : row;
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);
const query = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }
async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Row;
  if (!response.ok) { const error = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE"); (error as Error & { status?: number }).status = response.status; throw error; }
  return payload;
}
async function list(table: string, tenant: string, branch: string, extra: string[] = []) {
  const qs = [query("equal", "tenant_id", [tenant]), query("equal", "branch_id", [branch]), ...extra, query("orderDesc", "$createdAt"), query("limit", undefined, [100])];
  const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}
async function listAll(table: string, tenant: string, branch: string) {
  const all: Row[] = [];
  for (let offset = 0; offset < 100000; offset += 5000) {
    const qs = [query("equal", "tenant_id", [tenant]), query("equal", "branch_id", [branch]), query("orderDesc", "$createdAt"), query("limit", undefined, [5000]), query("offset", undefined, [offset])];
    const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(v => "queries[]=" + encodeURIComponent(v)).join("&")}`);
    const page = Array.isArray(result.rows) ? result.rows as Row[] : [];
    all.push(...page);
    if (page.length < 5000) return all;
  }
  throw new Error("LEDGER_PAGE_LIMIT_REACHED");
}
async function get(table: string, id: string) { return db(`/tablesdb/${DB}/tables/${table}/rows/${encodeURIComponent(id)}`); }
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

export async function GET(request: Request) {
  const staff = await getStaffUser("finance.read");
  if (!staff) return fail("لا تملك صلاحية عرض الحسابات المالية.", 403);
  const requested = new URL(request.url).searchParams.get("branch_id");
  const branch = requested && staff.branchIds.includes(requested) ? requested : staff.branchIds[0];
  if (!branch) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  try {
    const [accounts, categories, entries, allEntries] = await Promise.all([
      list(T.accounts, staff.tenantId, branch), list(T.categories, staff.tenantId, branch), list(T.ledger, staff.tenantId, branch), listAll(T.ledger, staff.tenantId, branch),
    ]);
    return NextResponse.json({
      branchId: branch,
      accounts: accounts.map(r => ({ $id: r.$id, ...rowData(r) })),
      categories: categories.map(r => ({ $id: r.$id, ...rowData(r) })),
      entries: entries.map(r => ({ $id: r.$id, ...rowData(r) })),
      balances: Object.fromEntries(accounts.map(row => { const account = rowData(row); const balance = Number(account.opening_balance_minor || 0) + allEntries.filter(entry => rowData(entry).account_id === row.$id).reduce((sum, entry) => sum + (rowData(entry).direction === "credit" ? 1 : -1) * Number(rowData(entry).amount_minor || 0), 0); return [String(row.$id), balance]; })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[finance] load", error);
    return fail("تعذّر تحميل البيانات المالية.", 502);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = await request.json().catch(() => null) as Row | null;
  if (!body || !validId(body.branch_id) || typeof body.action !== "string") return fail("بيانات العملية غير صالحة.");
  const staff = await getStaffUser("finance.manage");
  if (!staff || staff.readOnly || !staff.branchIds.includes(body.branch_id)) return fail("لا تملك صلاحية إدارة مالية هذا الفرع.", 403);
  const branch = body.branch_id;
  try {
    if (body.action === "create_account") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const type = String(body.account_type ?? "");
      if (!name || name.length > 120 || !["cash", "bank", "card_clearing", "receivable", "payable", "expense", "revenue", "equity", "inventory_asset"].includes(type)) return fail("اسم الحساب ونوعه مطلوبان.");
      const accounts = await list(T.accounts, staff.tenantId, branch);
      if (accounts.some(r => rowData(r).name === name)) return fail("يوجد حساب بنفس الاسم في هذا الفرع.", 409);
      const id = randomUUID();
      const data = { tenant_id: staff.tenantId, branch_id: branch, name, account_type: type, currency: "SAR", is_active: true, opening_balance_minor: 0, created_by: staff.id };
      await db(`/tablesdb/${DB}/tables/${T.accounts}/rows`, { method: "POST", body: JSON.stringify({ rowId: id, data }) });
      return NextResponse.json({ id, message: "تم إنشاء الحساب." }, { status: 201 });
    }
    if (body.action === "create_category") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const direction = String(body.direction ?? "");
      if (!name || name.length > 120 || !["income", "expense"].includes(direction)) return fail("اسم التصنيف واتجاهه مطلوبان.");
      const categories = await list(T.categories, staff.tenantId, branch);
      if (categories.some(r => rowData(r).name === name && rowData(r).direction === direction)) return fail("التصنيف موجود بالفعل.", 409);
      const id = randomUUID();
      const data = { tenant_id: staff.tenantId, branch_id: branch, name, direction, is_active: true, created_by: staff.id };
      await db(`/tablesdb/${DB}/tables/${T.categories}/rows`, { method: "POST", body: JSON.stringify({ rowId: id, data }) });
      return NextResponse.json({ id, message: "تم إنشاء التصنيف." }, { status: 201 });
    }
    if (body.action === "post_entry") {
      if (!validId(body.account_id) || !validId(body.category_id) || !validId(body.idempotency_key)) return fail("الحساب والتصنيف ومعرّف العملية مطلوبة.");
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000 || Math.round(amount * 100) <= 0) return fail("قيمة العملية غير صالحة.");
      const account = rowData(await get(T.accounts, body.account_id));
      const category = rowData(await get(T.categories, body.category_id));
      if (account.tenant_id !== staff.tenantId || account.branch_id !== branch || account.is_active !== true || !["cash", "bank", "card_clearing"].includes(String(account.account_type))) return fail("الحساب غير متاح لهذا الفرع.", 404);
      if (category.tenant_id !== staff.tenantId || category.branch_id !== branch || category.is_active !== true || !["income", "expense"].includes(String(category.direction))) return fail("التصنيف غير متاح لهذا الفرع.", 404);
      if ((body.direction === "income" ? "income" : body.direction === "expense" ? "expense" : "") !== category.direction) return fail("اتجاه العملية لا يطابق تصنيفها.");
      const idem = String(body.idempotency_key);
      try {
        const existing = await get(T.ledger, idem);
        const data = rowData(existing);
        if (data.tenant_id === staff.tenantId && data.branch_id === branch) return NextResponse.json({ id: idem, message: "العملية مسجلة مسبقًا؛ لم تتم إضافتها مرة أخرى.", duplicate: true });
        return fail("معرّف العملية مستخدم.", 409);
      } catch (error) { if ((error as Error & { status?: number }).status !== 404) throw error; }
      const now = new Date().toISOString(), minor = Math.round(amount * 100), direction = body.direction === "income" ? "credit" : "debit";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : "";
      const data = { tenant_id: staff.tenantId, branch_id: branch, account_id: body.account_id, entry_number: `JE-${now.slice(0,10).replaceAll("-","")}-${idem.slice(0,8).toUpperCase()}`, direction, amount_minor: minor, currency: "SAR", source_type: "manual_cashflow", source_id: idem, idempotency_key: idem, description: description || (direction === "credit" ? "إيراد" : "مصروف"), created_by: staff.id, reversal_of: "" };
      await transact([{ action: "create", databaseId: DB, tableId: T.ledger, rowId: idem, data }]);
      return NextResponse.json({ id: idem, amount_minor: minor, message: "تم تسجيل العملية المالية." }, { status: 201 });
    }
    return fail("نوع العملية غير مدعوم.");
  } catch (error) {
    console.error("[finance] write", error);
    const status = (error as Error & { status?: number }).status;
    return fail("تعذّر حفظ العملية المالية.", status && status >= 400 && status < 500 ? status : 502);
  }
}

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const TABLE = "finance_posting_mappings";
type Row = Record<string, unknown>;
const SPECS = {
  pos_cash: { label: "مبيعات نقدية", types: ["cash"] },
  pos_card: { label: "مبيعات بطاقات", types: ["card_clearing"] },
  pos_transfer: { label: "مبيعات تحويل بنكي", types: ["bank"] },
  pos_revenue: { label: "إيرادات المبيعات", types: ["revenue"] },
  purchase_inventory: { label: "أصل المخزون", types: ["inventory_asset"] },
  purchase_payable: { label: "الموردون / ذمم دائنة", types: ["payable"] },
  payroll_expense: { label: "مصروف الرواتب", types: ["expense"] },
  payroll_payable: { label: "رواتب مستحقة", types: ["payable"] },
  payroll_deductions_payable: { label: "استقطاعات رواتب مستحقة", types: ["payable"] },
} as const;
type MappingKey = keyof typeof SPECS;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const dataOf = (row: Row): Row => row.data && typeof row.data === "object" ? row.data as Row : row;
const q = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Row;
  if (!response.ok) { const error = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE") as Error & { status?: number }; error.status = response.status; throw error; }
  return payload;
}
async function list(table: string, tenant: string, branch: string) {
  const qs = [q("equal", "tenant_id", [tenant]), q("equal", "branch_id", [branch]), q("limit", undefined, [100])];
  const result = await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(x => "queries[]=" + encodeURIComponent(x)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }
export async function GET() {
  const staff = await getStaffUser("finance.read");
  if (!staff) return fail("لا تملك صلاحية عرض إعدادات الترحيل.", 403);
  const branch = staff.branchIds[0];
  if (!branch) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  try {
    const [mappings, accounts] = await Promise.all([list(TABLE, staff.tenantId, branch), list("finance_accounts", staff.tenantId, branch)]);
    return NextResponse.json({
      branchId: branch,
      mappings: Object.fromEntries(mappings.map(row => { const d = dataOf(row); return [String(d.mapping_key), String(d.account_id)]; })),
      accounts: accounts.map(row => ({ $id: String(row.$id), ...dataOf(row) })).filter((a: Row) => a.is_active === true),
      specs: Object.entries(SPECS).map(([key, value]) => ({ key, ...value })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[finance-posting-mappings] load", error);
    return fail("تعذّر تحميل إعدادات الترحيل المحاسبي.", 502);
  }
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = await request.json().catch(() => null) as Row | null;
  const staff = await getStaffUser("finance.manage");
  if (!staff || staff.readOnly) return fail("لا تملك صلاحية تعديل إعدادات الترحيل.", 403);
  const branch = typeof body?.branch_id === "string" && staff.branchIds.includes(body.branch_id) ? body.branch_id : staff.branchIds[0];
  if (!branch || !body || !body.mappings || typeof body.mappings !== "object" || Array.isArray(body.mappings)) return fail("بيانات إعدادات الترحيل غير مكتملة.");
  try {
    const [existingRows, accountRows] = await Promise.all([list(TABLE, staff.tenantId, branch), list("finance_accounts", staff.tenantId, branch)]);
    const existing = new Map(existingRows.map(row => [String(dataOf(row).mapping_key), row]));
    const accounts = new Map(accountRows.map(row => [String(row.$id), dataOf(row)]));
    const updates: Array<{ id: string; data: Row; create: boolean }> = [];
    for (const [rawKey, rawAccountId] of Object.entries(body.mappings as Row)) {
      if (!(rawKey in SPECS)) return fail("مفتاح حساب غير معروف.");
      const key = rawKey as MappingKey;
      const accountId = typeof rawAccountId === "string" ? rawAccountId : "";
      const account = accounts.get(accountId);
      if (!account || account.tenant_id !== staff.tenantId || account.branch_id !== branch || account.is_active !== true || !(SPECS[key].types as readonly string[]).includes(String(account.account_type))) {
        return fail(`الحساب المحدد لا يطابق نوع الإعداد: ${SPECS[key].label}.`);
      }
      const prior = existing.get(key);
      updates.push({ id: prior ? String(prior.$id) : randomUUID(), create: !prior, data: { tenant_id: staff.tenantId, branch_id: branch, mapping_key: key, account_id: accountId, created_by: staff.id, updated_at: new Date().toISOString() } });
    }
    if (!updates.length) return fail("لم يتم تحديد أي حسابات للحفظ.");
    const operations = updates.map(item => item.create
      ? { action: "create", databaseId: DB, tableId: TABLE, rowId: item.id, data: item.data }
      : { action: "update", databaseId: DB, tableId: TABLE, rowId: item.id, data: { account_id: item.data.account_id, updated_at: item.data.updated_at } });
    const tx = await db("/tablesdb/transactions", { method: "POST", body: JSON.stringify({ ttl: 60 }) });
    const txId = String(tx.$id ?? "");
    if (!txId) throw new Error("TRANSACTION_CREATE_FAILED");
    try {
      await db(`/tablesdb/transactions/${encodeURIComponent(txId)}/operations`, { method: "POST", body: JSON.stringify({ operations }) });
      await db(`/tablesdb/transactions/${encodeURIComponent(txId)}`, { method: "PATCH", body: JSON.stringify({ commit: true }) });
    } catch (error) {
      await db(`/tablesdb/transactions/${encodeURIComponent(txId)}`, { method: "PATCH", body: JSON.stringify({ rollback: true }) }).catch(() => null);
      throw error;
    }
    return NextResponse.json({ message: "تم حفظ ربط الحسابات لهذا الفرع.", saved: updates.map(x => x.data.mapping_key) });
  } catch (error) {
    console.error("[finance-posting-mappings] save", error);
    const status = (error as Error & { status?: number }).status;
    return fail("تعذّر حفظ إعدادات الترحيل المحاسبي.", status && status >= 400 && status < 500 ? status : 502);
  }
}

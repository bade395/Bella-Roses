import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const TABLE = "suppliers";
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);
const rowData = (v: Record<string, unknown>) => v.data && typeof v.data === "object" ? v.data as Record<string, unknown> : v;
const query = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });

async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, { ...init, headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers }, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) { const error = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE"); (error as Error & { status?: number }).status = response.status; throw error; }
  return payload;
}
async function list(tenant: string, branch: string) {
  const queries = [query("equal", "tenant_id", [tenant]), query("equal", "branch_id", [branch]), query("orderAsc", "name"), query("limit", undefined, [200])];
  const result = await db(`/tablesdb/${DB}/tables/${TABLE}/rows?${queries.map(x => "queries[]=" + encodeURIComponent(x)).join("&")}`);
  return Array.isArray(result.rows) ? result.rows as Record<string, unknown>[] : [];
}
function sameOrigin(request: Request) { const origin = request.headers.get("origin"); return Boolean(origin && origin === new URL(request.url).origin); }

export async function GET(request: Request) {
  const staff = await getStaffUser("procurement.read");
  if (!staff) return fail("لا تملك صلاحية عرض المشتريات والموردين.", 403);
  const requested = new URL(request.url).searchParams.get("branch_id");
  const branchId = requested && staff.branchIds.includes(requested) ? requested : staff.branchIds[0];
  if (!branchId) return fail("لا يوجد فرع مفعّل لحسابك.", 403);
  try {
    const suppliers = await list(staff.tenantId, branchId);
    return NextResponse.json({ branchId, suppliers: suppliers.map(row => ({ ...row, ...rowData(row) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[procurement] load", error);
    return fail("تعذّر تحميل الموردين.", 502);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !validId(body.branch_id)) return fail("بيانات المورد غير صالحة.");
  const staff = await getStaffUser("procurement.manage");
  if (!staff || staff.readOnly) return fail("لا تملك صلاحية إدارة الموردين.", 403);
  const branchId = body.branch_id;
  if (!staff.branchIds.includes(branchId)) return fail("الفرع غير متاح لحسابك.", 403);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 160) return fail("اسم المورد مطلوب وبحد أقصى 160 حرفًا.");
  const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : "";
  const email = typeof body.email === "string" ? body.email.trim().slice(0, 254) : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("البريد الإلكتروني غير صالح.");
  try {
    const current = await list(staff.tenantId, branchId);
    const code = typeof body.code === "string" ? body.code.trim().slice(0, 48) : "";
    if (code && current.some(row => String(rowData(row).code ?? "").toLowerCase() === code.toLowerCase())) return fail("كود المورد مستخدم بالفعل في هذا الفرع.", 409);
    const data = {
      tenant_id: staff.tenantId, branch_id: branchId, name, code, phone, email,
      tax_number: typeof body.tax_number === "string" ? body.tax_number.trim().slice(0, 40) : "",
      address: typeof body.address === "string" ? body.address.trim().slice(0, 2000) : "",
      payment_terms: typeof body.payment_terms === "string" ? body.payment_terms.trim().slice(0, 120) : "",
      notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : "",
      is_active: true, created_by: staff.id,
    };
    const created = await db(`/tablesdb/${DB}/tables/${TABLE}/rows`, { method: "POST", body: JSON.stringify({ rowId: randomUUID(), data }) });
    return NextResponse.json({ supplier: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[procurement] create supplier", error);
    const status = (error as Error & { status?: number }).status;
    return fail("تعذّر حفظ المورد في قاعدة البيانات.", status && status >= 400 && status < 500 ? status : 502);
  }
}

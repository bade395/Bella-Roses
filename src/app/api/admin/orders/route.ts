import { NextResponse } from "next/server";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
import { getAllowedNextStatuses } from "@/lib/order-workflow.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const STATUSES = ["new", "accepted", "preparing", "ready", "served", "cancelled"] as const;

function fail(message: string, status = 400) { return NextResponse.json({ error: message }, { status }); }
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}
async function call(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    ...init,
    headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  return { response, payload };
}
function q(value: unknown) { return `queries[]=${encodeURIComponent(JSON.stringify(value))}`; }

export async function GET(request: Request) {
  const staff = await getStaffUser("orders.read");
  if (!staff) return fail("غير مصرح أو لا تملك صلاحية قراءة الطلبات.", 403);
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      if (!/^[A-Za-z0-9._-]{1,36}$/.test(id)) return fail("رقم الطلب غير صالح.");
      const [order, items] = await Promise.all([
        call(`/tablesdb/${DB}/tables/orders/rows/${encodeURIComponent(id)}`),
        call(`/tablesdb/${DB}/tables/order_items/rows?${q({ method: "equal", attribute: "tenant_id", values: [staff.tenantId] })}&${q({ method: "equal", attribute: "order_id", values: [id] })}&${q({ method: "limit", values: [100] })}`),
      ]);
      if (!order.response.ok) return fail("الطلب غير موجود.", 404);
      if (!items.response.ok) throw new Error("ITEMS");
      const orderData = order.payload.data && typeof order.payload.data === "object"
        ? order.payload.data as Record<string, unknown>
        : order.payload;
      if (orderData.tenant_id !== staff.tenantId || typeof orderData.branch_id !== "string" || !staff.branchIds.includes(orderData.branch_id)) {
        return fail("الطلب غير موجود.", 404);
      }
      const itemRows = (items.payload.rows ?? []) as Array<Record<string, unknown>>;
      const scopedItems = itemRows.filter((row) => {
        const data = row.data && typeof row.data === "object" ? row.data as Record<string, unknown> : row;
        return data.tenant_id === staff.tenantId && data.branch_id === orderData.branch_id;
      });
      const safeOrder = staff.readOnly ? { ...order.payload, customer_name: undefined, notes: undefined, data: orderData ? { ...orderData, customer_name: undefined, notes: undefined } : undefined } : order.payload;\n      const safeItems = staff.readOnly ? scopedItems.map((row) => { const data = row.data && typeof row.data === "object" ? row.data as Record<string, unknown> : row; return { ...row, notes: undefined, data: { ...data, notes: undefined } }; }) : scopedItems;\n      return NextResponse.json({ order: safeOrder, items: safeItems }, { headers: { "Cache-Control": "no-store" } });
    }
    const [orders, tables] = await Promise.all([
      call(`/tablesdb/${DB}/tables/orders/rows?${q({ method: "equal", attribute: "tenant_id", values: [staff.tenantId] })}&${q({ method: "equal", attribute: "branch_id", values: staff.branchIds })}&${q({ method: "notEqual", attribute: "status", values: ["served"] })}&${q({ method: "notEqual", attribute: "status", values: ["cancelled"] })}&${q({ method: "orderDesc", attribute: "$createdAt" })}&${q({ method: "limit", values: [100] })}`),
      call(`/tablesdb/${DB}/tables/restaurant_tables/rows?${q({ method: "equal", attribute: "tenant_id", values: [staff.tenantId] })}&${q({ method: "equal", attribute: "branch_id", values: staff.branchIds })}&${q({ method: "limit", values: [100] })}`),
    ]);
    if (!orders.response.ok || !tables.response.ok) throw new Error("LIST");
    const safeOrders = ((orders.payload.rows ?? []) as Array<Record<string, unknown>>).map((row) => { const data = row.data && typeof row.data === "object" ? row.data as Record<string, unknown> : row; if (!staff.readOnly) return row; const safe = { ...row, customer_name: undefined, notes: undefined }; if (row.data && typeof row.data === "object") safe.data = { ...data, customer_name: undefined, notes: undefined }; return safe; });\n    const safeTables = ((tables.payload.rows ?? []) as Array<Record<string, unknown>>).map((row) => { const data = row.data && typeof row.data === "object" ? row.data as Record<string, unknown> : row; const safe = { ...row, qr_token: undefined, tenant_id: undefined, branch_id: undefined }; if (row.data && typeof row.data === "object") safe.data = { ...data, qr_token: undefined, tenant_id: undefined, branch_id: undefined }; return safe; });\n    return NextResponse.json({ orders: safeOrders, tables: safeTables }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("Admin orders read failed", cause instanceof Error ? cause.message : "unknown");
    return fail("تعذّر تحميل الطلبات.", 502);
  }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return fail("طلب غير مسموح.", 403);
  const staff = await getStaffUser("orders.update");
  if (!staff) return fail("غير مصرح أو لا تملك صلاحية تحديث الطلبات.", 403);
  const body = await request.json().catch(() => null) as { id?: unknown; status?: unknown } | null;
  if (!body || typeof body.id !== "string" || !/^[A-Za-z0-9._-]{1,36}$/.test(body.id) || typeof body.status !== "string" || !STATUSES.includes(body.status as typeof STATUSES[number])) {
    return fail("بيانات تحديث الطلب غير صالحة.");
  }
  const roleStatuses: Record<string, readonly string[]> = {
    kitchen: ["accepted", "preparing", "ready"],
    service: ["ready", "served", "cancelled"],
  };
  const allowedStatuses = roleStatuses[staff.role];
  if (allowedStatuses && !allowedStatuses.includes(body.status)) {
    return fail("هذا الدور لا يملك صلاحية نقل الطلب إلى هذه الحالة.", 403);
  }
  try {
    const current = await call(`/tablesdb/${DB}/tables/orders/rows/${encodeURIComponent(body.id)}`);
    if (!current.response.ok) return fail("الطلب غير موجود.", current.response.status === 404 ? 404 : 502);
    const currentData = current.payload.data && typeof current.payload.data === "object"
      ? current.payload.data as Record<string, unknown>
      : current.payload;
    if (currentData.tenant_id !== staff.tenantId || typeof currentData.branch_id !== "string" || !staff.branchIds.includes(currentData.branch_id)) {
      return fail("الطلب غير موجود.", 404);
    }
    const currentStatus = String(currentData.status ?? "");
    const allowedNext = getAllowedNextStatuses(currentStatus, staff.role);
    if (!allowedNext.includes(body.status as (typeof STATUSES)[number])) {
      return fail("انتقال حالة الطلب غير مسموح. حدّث الطلب من حالته الحالية.", 409);
    }
    const result = await call(`/tablesdb/${DB}/tables/orders/rows/${encodeURIComponent(body.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ data: { status: body.status } }),
    });
    if (!result.response.ok) return fail("تعذّر تحديث حالة الطلب.", result.response.status === 404 ? 404 : 502);
    return NextResponse.json({ order: result.payload });
  } catch (cause) {
    console.error("Admin order update failed", cause instanceof Error ? cause.message : "unknown");
    return fail("تعذّر تحديث حالة الطلب.", 502);
  }
}

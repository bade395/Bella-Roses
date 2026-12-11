import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { resolveTenantForHost, getActiveTenantBranchIds, getTenantMenu, listTenantRows } from "@/lib/bade3/appwrite-platform-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dataOf(row: Record<string, unknown>) {
  const data = row.data && typeof row.data === "object" ? row.data as Record<string, unknown> : row;
  return { ...row, ...data };
}

export async function GET() {
  try {
    const incoming = await headers();
    const host = incoming.get("x-forwarded-host") ?? incoming.get("host");
    const tenant = await resolveTenantForHost(host);
    if (!tenant || tenant.status !== "active" || tenant.slug !== "bella-roses") {
      return NextResponse.json({ error: "المعاينة غير متاحة لهذا النطاق." }, { status: 404 });
    }

    const [menu, branchIds, rawTables, rawOrders] = await Promise.all([
      getTenantMenu(tenant.id),
      getActiveTenantBranchIds(tenant.id),
      listTenantRows<Record<string, unknown>>("restaurant_tables", tenant.id, undefined, 100),
      listTenantRows<Record<string, unknown>>("orders", tenant.id, undefined, 100),
    ]);

    const tables = rawTables.map((row) => {
      const value = dataOf(row as unknown as Record<string, unknown>);
      return { id: row.$id, table_number: value.table_number, label: value.label, is_active: value.is_active !== false };
    });
    const orders = rawOrders.map((row) => {
      const value = dataOf(row as unknown as Record<string, unknown>);
      return {
        id: row.$id,
        order_number: value.order_number,
        table_id: value.table_id,
        status: value.status,
        subtotal: Number(value.subtotal ?? 0),
        created_at: row.$createdAt ?? value.$createdAt ?? null,
      };
    }).filter((order) => !order.status || typeof order.status === "string");

    const visibleOrders = orders.filter((order) => {
      const row = rawOrders.find((entry) => entry.$id === order.id);
      const value = row ? dataOf(row as unknown as Record<string, unknown>) : {};
      return typeof value.branch_id === "string" && branchIds.includes(value.branch_id);
    });

    const counts = {
      total: visibleOrders.length,
      active: visibleOrders.filter((o) => !["served", "cancelled"].includes(String(o.status))).length,
      served: visibleOrders.filter((o) => o.status === "served").length,
      cancelled: visibleOrders.filter((o) => o.status === "cancelled").length,
      servedValue: visibleOrders.filter((o) => o.status === "served").reduce((sum, o) => sum + (Number.isFinite(o.subtotal) ? o.subtotal : 0), 0),
    };

    return NextResponse.json({
      brand: "Bella Roses",
      categories: menu.categories.map((c) => ({ id: c.$id, name_ar: c.name_ar, name_en: c.name_en, description_ar: c.description_ar, sort_order: c.sort_order })),
      products: menu.products.map((p) => ({ id: p.$id, category_id: p.category_id, name_ar: p.name_ar, name_en: p.name_en, description_ar: p.description_ar, price: p.price, image_id: p.image_id, is_featured: p.is_featured })),
      tables,
      orders: visibleOrders.map(({ id, order_number, table_id, status, subtotal, created_at }) => ({ id, order_number, table_id, status, subtotal, created_at })),
      counts,
      generatedAt: new Date().toISOString(),
    }, { headers: { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow" } });
  } catch (error) {
    console.error("Public read-only preview failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "تعذّر تحميل بيانات المعاينة حاليًا." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

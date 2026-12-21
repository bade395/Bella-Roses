"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAllowedNextStatuses } from "@/lib/order-workflow.mjs";

type Order = { $id: string; order_number: string; table_id: string; status: string; subtotal: number; notes?: string; $createdAt: string };
type Item = { $id: string; product_name_ar: string; product_name_en?: string; quantity: number; notes?: string };
type Table = { $id: string; table_number: number; label?: string };
type Ticket = Order & { items: Item[]; detailError?: boolean };

const labels: Record<string, string> = { new: "طلب جديد", accepted: "تم الاستلام", preparing: "قيد التحضير", ready: "جاهز للتقديم" };
function elapsed(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "الآن";
  if (minutes < 60) return minutes + " دقيقة";
  return Math.floor(minutes / 60) + " س " + (minutes % 60) + " د";
}

export default function KitchenDisplayPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [role, setRole] = useState("kitchen");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  const [clock, setClock] = useState(Date.now());

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const meResponse = await fetch("/api/admin/me", { cache: "no-store" });
      if (meResponse.status === 401) { router.replace("/admin/login"); return; }
      const me = await meResponse.json();
      if (!meResponse.ok) throw new Error(me.error ?? "تعذّر التحقق من الحساب.");
      setRole(me.staff?.role ?? "owner");
      const response = await fetch("/api/admin/orders", { cache: "no-store" });
      if (response.status === 401) { router.replace("/admin/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل الطلبات.");
      const active = (data.orders ?? []).filter((order: Order) => ["new", "accepted", "preparing"].includes(order.status)) as Order[];
      const details: Ticket[] = await Promise.all(active.map(async (order): Promise<Ticket> => {
        try {
          const detailResponse = await fetch("/api/admin/orders?id=" + encodeURIComponent(order.$id), { cache: "no-store" });
          if (!detailResponse.ok) return { ...order, items: [], detailError: true };
          const detail = await detailResponse.json();
          return { ...order, items: (detail.items ?? []) as Item[] };
        } catch { return { ...order, items: [], detailError: true }; }
      }));
      setTickets(details);
      setTables(data.tables ?? []);
      setError(details.some((ticket) => ticket.detailError) ? "بعض تفاصيل الطلبات لم تُحمّل؛ اضغط تحديث للمحاولة مرة أخرى." : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء تحميل شاشة المطبخ.");
    } finally { if (!silent) setLoading(false); }
  }, [router]);

  useEffect(() => {
    void load();
    const refresh = window.setInterval(() => void load(true), 8000);
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => { window.clearInterval(refresh); window.clearInterval(timer); };
  }, [load]);

  const tableMap = useMemo(() => new Map(tables.map((table) => [table.$id, table])), [tables]);
  const counts = useMemo(() => ({
    incoming: tickets.filter((ticket) => ticket.status === "new").length,
    preparing: tickets.filter((ticket) => ["accepted", "preparing"].includes(ticket.status)).length,
  }), [tickets]);

  async function move(order: Ticket, status: string) {
    setSaving(order.$id); setError("");
    try {
      const response = await fetch("/api/admin/orders", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.$id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحديث حالة الطلب.");
      if (status === "ready") setTickets((current) => current.filter((ticket) => ticket.$id !== order.$id));
      else setTickets((current) => current.map((ticket) => ticket.$id === order.$id ? { ...ticket, status } : ticket));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر تحديث حالة الطلب.");
    } finally { setSaving(""); }
  }

  const canManage = ["owner", "manager", "kitchen"].includes(role);
  return (
    <main className="min-h-screen bg-[#171614] text-[#f8f4ec]" dir="rtl">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#171614]/95 px-5 py-4 backdrop-blur">
        <div><p className="text-xs tracking-[0.28em] text-amber-300">BELLA ROSES · KITCHEN</p><h1 className="mt-1 text-2xl font-semibold">شاشة تشغيل المطبخ</h1></div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/5 px-4 py-2 text-sm"><span className="text-amber-300">{counts.incoming}</span> جديد</div>
          <div className="rounded-xl bg-white/5 px-4 py-2 text-sm"><span className="text-emerald-300">{counts.preparing}</span> قيد التحضير</div>
          <button type="button" onClick={() => void load()} className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/10">تحديث ↻</button>
          <Link href="/admin/orders" className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/10">إدارة الطلبات</Link>
        </div>
      </header>
      <section className="mx-auto max-w-[1600px] px-5 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm text-white/55">
          <p>تحديث تلقائي كل 8 ثوانٍ · {new Date(clock).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}</p>
          <p>الطلبات مرتبة من الأقدم للأحدث حسب وقت الوصول</p>
        </div>
        {error ? <div role="alert" className="mb-5 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</div> : null}
        {loading ? <div className="rounded-2xl border border-white/10 p-12 text-center text-white/60">جارٍ تحميل طلبات المطبخ...</div> : tickets.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-16 text-center"><div className="mb-3 text-4xl">✿</div><h2 className="text-xl font-semibold">المطبخ هادئ الآن</h2><p className="mt-2 text-sm text-white/50">ستظهر الطلبات الجديدة هنا فور وصولها.</p></div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {[...tickets].sort((a, b) => new Date(a.$createdAt).getTime() - new Date(b.$createdAt).getTime()).map((ticket) => {
              const table = tableMap.get(ticket.table_id);
              const next = getAllowedNextStatuses(ticket.status, role) as string[];
              const desired = ticket.status === "new" || ticket.status === "accepted" ? "preparing" : ticket.status === "preparing" ? "ready" : "";
              const actionStatus = next.includes(desired) ? desired : next[0];
              const cardClass = ticket.status === "new" ? "border-amber-300/50" : "border-white/10";
              const pillClass = ticket.status === "new" ? "bg-amber-300/15 text-amber-200" : "bg-emerald-300/15 text-emerald-200";
              return (
                <article key={ticket.$id} className={"overflow-hidden rounded-2xl border " + cardClass + " bg-[#24221f] shadow-xl"}>
                  <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
                    <div><p className="text-xs text-white/45">رقم الطلب</p><h2 className="mt-1 text-3xl font-bold tracking-wide" dir="ltr">{ticket.order_number}</h2><p className="mt-1 text-sm text-white/65">طاولة {table?.table_number ?? "—"} {table?.label ? "· " + table.label : ""}</p></div>
                    <div className="text-left"><span className={"inline-block rounded-full px-3 py-1 text-xs " + pillClass}>{labels[ticket.status] ?? ticket.status}</span><p className="mt-2 text-xs text-white/45">{elapsed(ticket.$createdAt)}</p></div>
                  </div>
                  <div className="space-y-3 p-4">
                    {ticket.detailError ? <p className="text-sm text-red-300">تعذّر تحميل الأصناف.</p> : ticket.items.length ? ticket.items.map((item) => (
                      <div key={item.$id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-3 last:border-0">
                        <div className="min-w-0"><p className="font-semibold">{item.product_name_ar}</p>{item.product_name_en ? <p className="text-xs text-white/40">{item.product_name_en}</p> : null}{item.notes ? <p className="mt-1 text-xs text-amber-200">ملاحظة: {item.notes}</p> : null}</div>
                        <strong className="shrink-0 rounded-lg bg-white/10 px-3 py-1 text-lg" dir="ltr">× {item.quantity}</strong>
                      </div>
                    )) : <p className="text-sm text-white/45">لا توجد تفاصيل أصناف.</p>}
                    {ticket.notes ? <div className="rounded-lg bg-amber-300/10 p-3 text-sm text-amber-100">ملاحظات الطلب: {ticket.notes}</div> : null}
                  </div>
                  {canManage ? <div className="border-t border-white/10 p-4"><button type="button" disabled={!actionStatus || saving === ticket.$id || ticket.detailError} onClick={() => void move(ticket, actionStatus)} className="w-full rounded-xl bg-amber-300 px-4 py-3 font-bold text-[#201b12] transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-40">{saving === ticket.$id ? "جارٍ الحفظ..." : ticket.status === "new" ? "استلام الطلب" : ticket.status === "accepted" ? "بدء التحضير" : "تم التجهيز · إرسال للخدمة"}</button></div> : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

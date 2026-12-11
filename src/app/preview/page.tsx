"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Snapshot = {
  categories: { id: string; name_ar: string; name_en?: string; description_ar?: string }[];
  products: { id: string; category_id: string; name_ar: string; name_en?: string; description_ar?: string; price: number; image_id?: string; is_featured?: boolean }[];
  tables: { id: string; table_number: number; label?: string; is_active: boolean }[];
  orders: { id: string; order_number?: string; table_id?: string; status?: string; subtotal: number; created_at?: string | null }[];
  counts: { total: number; active: number; served: number; cancelled: number; servedValue: number };
  generatedAt: string;
};

const tabs = ["المنيو", "الطلبات", "الأرشيف", "التقارير", "الطاولات وQR", "شاشة العرض"] as const;
type Tab = typeof tabs[number];

export default function PublicPreviewPage() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [tab, setTab] = useState<Tab>("المنيو");
  const [category, setCategory] = useState("all");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/public-preview", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذّر تحميل المعاينة.");
      setData(result);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تحميل المعاينة.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visibleProducts = useMemo(() => !data ? [] : data.products.filter((p) => category === "all" || p.category_id === category), [data, category]);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "Bella Roses — معاينة الموقع", url });
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    } catch { /* user dismissed the native share sheet */ }
  }

  const tableNumber = (id?: string) => data?.tables.find((t) => t.id === id)?.table_number ?? "—";
  const money = (v: number) => `${Number(v || 0).toFixed(2)} ر.س`;

  return <main className="admin-dashboard">
    <header className="admin-dashboard-header">
      <Link className="admin-auth-brand" href="/">BELLA ROSES <span>✿</span></Link>
      <div className="admin-header-actions">
        <span className="admin-status">وضع مشاهدة فقط</span>
        <button className="admin-secondary-button" type="button" onClick={() => void share()}>{copied ? "تم نسخ الرابط" : "مشاركة المعاينة ↗"}</button>
      </div>
    </header>
    <section className="admin-dashboard-content admin-menu-content">
      <p className="admin-auth-eyebrow">BELLA ROSES · PUBLIC PREVIEW</p>
      <h1>المعاينة الكاملة للموقع</h1>
      <p>استعرض أقسام النظام وبيانات المطعم الفعلية. جميع الشاشات هنا للعرض فقط ولا تسمح بتعديل أي بيانات.</p>
      <nav className="admin-menu-tabs" aria-label="أقسام المعاينة">{tabs.map((item) => <button type="button" key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item}</button>)}</nav>
      {error ? <div className="admin-error-banner" role="alert">{error}<button type="button" onClick={() => void load()}>إعادة المحاولة</button></div> : null}
      {!data && !error ? <div className="admin-empty-state">جارٍ تحميل بيانات Bella Roses...</div> : null}
      {data ? <>
        {tab === "المنيو" ? <>
          <div className="admin-list-toolbar">{data.categories.map((c) => <button type="button" key={c.id} className={category === c.id ? "active" : ""} onClick={() => setCategory(c.id)}>{c.name_ar}</button>)}<button type="button" className={category === "all" ? "active" : ""} onClick={() => setCategory("all")}>الكل</button></div>
          <div className="admin-department-grid">{visibleProducts.map((p) => <article className="admin-department-card" key={p.id}><span className="admin-department-tag">{data.categories.find((c) => c.id === p.category_id)?.name_ar ?? "منيو"}</span><strong>{p.name_ar}</strong>{p.name_en ? <small>{p.name_en}</small> : null}{p.description_ar ? <small>{p.description_ar}</small> : null}<b>{money(p.price)}</b>{p.is_featured ? <span className="admin-status">مميز</span> : null}</article>)}</div>
          {!visibleProducts.length ? <div className="admin-empty-state">لا توجد أصناف في هذا التصنيف.</div> : null}
        </> : null}
        {tab === "الطلبات" || tab === "شاشة العرض" ? <><div className="admin-stats"><div><span>كل الطلبات</span><strong>{data.counts.total}</strong></div><div><span>قيد التنفيذ</span><strong>{data.counts.active}</strong></div><div><span>تم التقديم</span><strong>{data.counts.served}</strong></div></div><div className="admin-department-grid">{data.orders.filter((o) => !["served","cancelled"].includes(String(o.status))).map((o) => <article className="admin-department-card" key={o.id}><span className="admin-department-tag">{o.status ?? "طلب"}</span><strong>{o.order_number ?? o.id}</strong><small>طاولة {tableNumber(o.table_id)}</small><b>{money(o.subtotal)}</b></article>)}</div></> : null}
        {tab === "الأرشيف" ? <><div className="admin-stats"><div><span>طلبات مقدمة</span><strong>{data.counts.served}</strong></div><div><span>طلبات ملغاة</span><strong>{data.counts.cancelled}</strong></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>الطاولة</th><th>القيمة</th><th>الحالة</th></tr></thead><tbody>{data.orders.filter((o) => ["served","cancelled"].includes(String(o.status))).map((o) => <tr key={o.id}><td>{o.order_number ?? o.id}</td><td>{o.created_at ? new Date(o.created_at).toLocaleString("ar-SA") : "—"}</td><td>{tableNumber(o.table_id)}</td><td>{money(o.subtotal)}</td><td>{o.status === "served" ? "تم التقديم" : "ملغي"}</td></tr>)}</tbody></table></div></> : null}
        {tab === "التقارير" ? <><div className="admin-stats"><div><span>إجمالي الطلبات المعروضة</span><strong>{data.counts.total}</strong></div><div><span>قيمة الطلبات المقدمة</span><strong>{money(data.counts.servedValue)}</strong></div><div><span>متوسط الطلب المقدم</span><strong>{money(data.counts.served ? data.counts.servedValue / data.counts.served : 0)}</strong></div></div><p className="admin-data-note">هذه مؤشرات للبيانات المتاحة في المعاينة، وليست تقريرًا محاسبيًا نهائيًا.</p></> : null}
        {tab === "الطاولات وQR" ? <><div className="admin-stats"><div><span>إجمالي الطاولات</span><strong>{data.tables.length}</strong></div><div><span>الطاولات النشطة</span><strong>{data.tables.filter((t) => t.is_active).length}</strong></div></div><div className="admin-department-grid">{data.tables.map((t) => <article className="admin-department-card" key={t.id}><strong>طاولة {t.table_number}</strong><small>{t.label || "بدون وصف"}</small><span className={t.is_active ? "admin-status" : "admin-status off"}>{t.is_active ? "نشطة" : "متوقفة"}</span><small>رمز QR مخفي في رابط المشاهدة العام</small></article>)}</div></> : null}
        <p className="admin-data-note">آخر تحديث: {new Date(data.generatedAt).toLocaleString("ar-SA")} · لا تظهر بيانات العملاء أو رموز QR السرية في هذه النسخة.</p>
      </> : null}
    </section>
  </main>;
}

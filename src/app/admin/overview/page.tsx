"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Report = {
  totalOrders: number;
  servedOrders: number;
  cancelledOrders: number;
  activeOrders: number;
  servedValue: number;
  averageServedOrder: number;
  daily: Array<{ date: string; orders: number; served: number; cancelled: number; revenue: number }>;
};

const modules = [
  { href: "/admin/orders", title: "إدارة الطلبات", description: "متابعة الطلبات النشطة وتحديث حالتها.", mark: "01" },
  { href: "/admin", title: "إدارة المنيو", description: "الأصناف والتصنيفات والأسعار والصور.", mark: "02" },
  { href: "/admin/tables", title: "الطاولات و QR", description: "إدارة الطاولات وروابط الطلب.", mark: "03" },
  { href: "/admin/reports", title: "تقارير المبيعات", description: "قراءة أداء الطلبات والقيمة المسجلة.", mark: "04" },
  { href: "/admin/staff", title: "فريق العمل", description: "دعوات الموظفين والأدوار والصلاحيات.", mark: "05" },
  { href: "/admin/orders/archive", title: "أرشيف الطلبات", description: "مراجعة الطلبات المكتملة والملغاة.", mark: "06" },
];

export default function OperationsOverviewPage() {
  const router = useRouter();
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/reports?days=7", { cache: "no-store" });
      if (response.status === 401) { router.replace("/admin/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل ملخص التشغيل.");
      setReport(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء تحميل الملخص.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  return (
    <main className="admin-dashboard">
      <header className="admin-dashboard-header">
        <Link className="admin-auth-brand" href="/">BELLA ROSES <span>✿</span></Link>
        <div className="admin-header-actions">
          <Link className="admin-tables-link" href="/admin/orders">الطلبات</Link>
          <Link className="admin-tables-link" href="/admin/reports">التقارير</Link>
          <Link className="admin-tables-link" href="/admin">المنيو</Link><Link className="admin-tables-link" href="/admin/erp">مركز ERP</Link>
        </div>
      </header>
      <section className="admin-dashboard-content admin-menu-content">
        <p className="admin-auth-eyebrow">BELLA ROSES · OPERATIONS</p>
        <div className="orders-page-title">
          <div><h1>لوحة التشغيل</h1><p>نظرة واحدة على أدوات إدارة المطعم وأداء آخر سبعة أيام.</p></div>
          <button type="button" onClick={() => void load()} disabled={loading}>↻ تحديث</button>
        </div>

        {error ? <p className="admin-error-banner" role="alert">{error}</p> : null}
        <div className="admin-stats report-stats">
          <div><span>إجمالي الطلبات · 7 أيام</span><strong>{loading ? "—" : report?.totalOrders ?? 0}</strong></div>
          <div><span>طلبات تم تقديمها</span><strong>{loading ? "—" : report?.servedOrders ?? 0}</strong></div>
          <div><span>طلبات نشطة</span><strong>{loading ? "—" : report?.activeOrders ?? 0}</strong></div>
          <div><span>طلبات ملغاة</span><strong>{loading ? "—" : report?.cancelledOrders ?? 0}</strong></div>
          <div><span>قيمة الطلبات المقدّمة</span><strong>{loading ? "—" : (report?.servedValue ?? 0).toFixed(2)} <small>ر.س</small></strong></div>
          <div><span>متوسط الطلب المقدّم</span><strong>{loading ? "—" : (report?.averageServedOrder ?? 0).toFixed(2)} <small>ر.س</small></strong></div>
        </div>

        <div className="archive-report-heading"><h2>أقسام الإدارة</h2></div>
        <div className="orders-card-grid">
          {modules.map((item) => (
            <Link className="orders-admin-card" href={item.href} key={item.href} style={{ textDecoration: "none" }}>
              <div className="orders-admin-card-top"><span className="orders-status-pill">{item.mark}</span><span aria-hidden="true">↗</span></div>
              <strong className="orders-admin-number">{item.title}</strong>
              <p className="orders-admin-meta">{item.description}</p>
            </Link>
          ))}
        </div>
        <p className="admin-data-note">الأرقام المعروضة قراءة تشغيلية من سجلات الطلبات الحالية، وليست كشفًا محاسبيًا أو إثباتًا للتحصيل. وحدات نقاط البيع والمخزون والموارد البشرية والمشتريات لم تُفعّل بعد كعمليات مرتبطة بقاعدة البيانات.</p>
      </section>
    </main>
  );
}

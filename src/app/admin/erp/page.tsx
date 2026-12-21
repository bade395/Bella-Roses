"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Module = {
  title: string;
  description: string;
  href?: string;
  status: "available" | "planned";
  group: string;
};

const modules: Module[] = [
  { group: "التشغيل اليومي", title: "إدارة الطلبات", description: "متابعة الطلبات الحالية والأرشيف وشاشة العرض.", href: "/admin/orders", status: "available" },
  { group: "التشغيل اليومي", title: "الطاولات وQR", description: "إدارة الطاولات وربطها بطلبات العملاء.", href: "/admin/tables", status: "available" },
  { group: "التشغيل اليومي", title: "الكاشير ونقاط البيع POS", description: "شاشة البيع والفواتير والورديات وإغلاق الصندوق.", href: "/admin/pos", status: "available" },
  { group: "التشغيل اليومي", title: "شاشة المطبخ KDS", description: "استلام تذاكر التحضير وعرض تفاصيل الأصناف والكميات والملاحظات وتحديث حالة التجهيز.", href: "/admin/kitchen", status: "available" },
  { group: "المنيو والتكلفة", title: "إدارة المنيو والأصناف", description: "الأقسام والمنتجات والأسعار وصور المنتجات.", href: "/admin", status: "available" },
  { group: "المنيو والتكلفة", title: "الوصفات وتكلفة الأصناف", description: "ربط المنتجات بمكونات المخزون وإصدارات الوصفات وحساب التكلفة التقديرية.", href: "/admin/recipes", status: "available" },
  { group: "المخزون والمشتريات", title: "المخزون وحركات الأصناف", description: "أرصدة المخزون والتسويات والتوريد والصرف والهالك.", href: "/admin/inventory", status: "available" },
  { group: "المخزون والمشتريات", title: "المشتريات والموردون", description: "دليل الموردين وبيانات التواصل وشروط الدفع؛ دورة أوامر الشراء قيد الاستكمال.", href: "/admin/procurement", status: "available" },
  { group: "المخزون والمشتريات", title: "الهالك والتالف", description: "تسجيل الهالك وأسبابه وتأثيره على الرصيد.", status: "planned" },
  { group: "الموارد البشرية", title: "ملفات الموظفين", description: "السجل الوظيفي وبيانات الموظفين ورواتبهم الأساسية.", href: "/admin/hr", status: "available" },
  { group: "الموارد البشرية", title: "أرشيف مستندات الموظفين", description: "رفع وحفظ وتنزيل العقود والهويات والشهادات في تخزين خاص.", href: "/admin/hr/documents", status: "available" },
  { group: "الموارد البشرية", title: "الحضور والإجازات", description: "تسجيل الحضور والانصراف وطلبات الإجازات واعتمادها وإدارة بيانات الموظفين.", href: "/admin/hr", status: "available" },
  { group: "الموارد البشرية", title: "مسيرات الرواتب", description: "إنشاء مسيرات شهرية من الرواتب الأساسية ومراجعتها واعتمادها دون صرف آلي.", href: "/admin/payroll", status: "available" },
  { group: "المالية والتقارير", title: "التقارير التشغيلية", description: "تقارير الطلبات والمبيعات والأداء المتاحة حاليًا.", href: "/admin/reports", status: "available" },
  { group: "المالية والتقارير", title: "الخزينة والحسابات", description: "الحسابات النقدية والبنكية وتصنيفات الإيرادات والمصروفات وسجل القيود.", href: "/admin/finance", status: "available" },
  { group: "الإدارة", title: "المستخدمون والصلاحيات", description: "إدارة وصول الموظفين حسب الدور والفرع.", href: "/admin/staff", status: "available" },
];

const groups = ["التشغيل اليومي", "المنيو والتكلفة", "المخزون والمشتريات", "الموارد البشرية", "المالية والتقارير", "الإدارة"];

export default function ErpHubPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/me", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("unauthorized");
        const data = await response.json();
        if (!active) return;
        const permissions: string[] = data.staff?.permissions ?? [];
        if (data.staff?.role === "owner" || permissions.includes("menu.manage") || permissions.includes("orders.read") || permissions.includes("reports.read") || permissions.includes("pos.use") || permissions.includes("inventory.read")) {
          setAllowed(true);
        } else {
          router.replace("/admin/orders");
        }
      })
      .catch(() => router.replace("/admin/login"))
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [router]);

  if (checking || !allowed) {
    return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] p-8 text-[#40352f]"><p>جارٍ التحقق من صلاحية الدخول…</p></main>;
  }

  const availableCount = modules.filter(item => item.status === "available").length;

  return (
    <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-8 text-[#40352f] sm:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-sm font-semibold tracking-wide text-[#9b7864]">BELLA ROSES · ERP</p>
            <h1 className="text-3xl font-bold">مركز إدارة المنشأة</h1>
            <p className="mt-2 text-sm text-[#7d716a]">الوصول الموحد لوحدات التشغيل والإدارة.</p>
          </div>
          <Link href="/admin" className="rounded-xl border border-[#dfd5ce] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#faf8f6]">العودة لإدارة المنيو</Link>
        </header>

        <section className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#e9e0d9] bg-white p-5"><p className="text-sm text-[#8b7b72]">إجمالي الوحدات</p><p className="mt-2 text-3xl font-bold">{modules.length}</p></div>
          <div className="rounded-2xl border border-[#e9e0d9] bg-white p-5"><p className="text-sm text-[#8b7b72]">الوحدات المتاحة حاليًا</p><p className="mt-2 text-3xl font-bold text-emerald-700">{availableCount}</p></div>
          <div className="rounded-2xl border border-[#e9e0d9] bg-white p-5"><p className="text-sm text-[#8b7b72]">وحدات قيد التنفيذ</p><p className="mt-2 text-3xl font-bold text-amber-700">{modules.length - availableCount}</p></div>
        </section>

        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          تنبيه واضح: هذه الصفحة تجمع الوحدات الموجودة فعليًا وتوضح الوحدات المخطط لها. الوحدات التي تحمل حالة «قريبًا» ليست شاشات تشغيلية ولا تحفظ معاملات في قاعدة البيانات بعد.
        </div>

        <div className="space-y-8">
          {groups.map(group => (
            <section key={group}>
              <h2 className="mb-3 text-lg font-bold">{group}</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {modules.filter(item => item.group === group).map(item => (
                  <article key={item.title} className="rounded-2xl border border-[#e9e0d9] bg-white p-5 shadow-sm">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="font-bold">{item.title}</h3>
                      <span className={item.status === "available" ? "shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800" : "shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"}>
                        {item.status === "available" ? "متاح" : "قريبًا"}
                      </span>
                    </div>
                    <p className="min-h-12 text-sm leading-6 text-[#7d716a]">{item.description}</p>
                    {item.href ? <Link href={item.href} className="mt-4 inline-flex rounded-lg bg-[#6e4b3b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#573a2e]">فتح الوحدة</Link> : <span className="mt-4 inline-flex rounded-lg bg-[#f3efeb] px-4 py-2 text-sm text-[#8b7b72]">لم يتم تفعيل الوظائف بعد</span>}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

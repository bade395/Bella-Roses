"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Product = { $id: string; name_ar: string; name_en?: string; price: number; category_id: string; section?: string };
type Category = { $id: string; name_ar: string; name_en?: string };
type Shift = { $id: string; status: string; opening_cash: number; opened_at: string };
type Invoice = { $id: string; invoice_number: string; total: number; payment_method: string; issued_at: string };
type CartItem = { product: Product; quantity: number };
type PendingCheckout = { key: string; payload: Record<string, unknown> };

const money = (value: number) => new Intl.NumberFormat("ar-SA", { style: "currency", currency: "SAR" }).format(value || 0);

export default function PosPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [shift, setShift] = useState<Shift | null>(null);
  const [branchId, setBranchId] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [payment, setPayment] = useState("cash");
  const [paid, setPaid] = useState("");
  const [discount, setDiscount] = useState("0");
  const [openingCash, setOpeningCash] = useState("0");
  const [closingCash, setClosingCash] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingCheckout, setPendingCheckout] = useState<PendingCheckout | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/pos", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) { router.replace("/admin/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل نقطة البيع.");
      setProducts(data.products ?? []);
      setCategories(data.categories ?? []);
      setInvoices(data.invoices ?? []);
      setShift(data.shift ?? null);
      setBranchId(data.branchId ?? "");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء التحميل.");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => products.filter(product =>
    (categoryId === "all" || product.category_id === categoryId) &&
    (product.name_ar.toLowerCase().includes(search.toLowerCase()) || (product.name_en ?? "").toLowerCase().includes(search.toLowerCase()))
  ), [products, categoryId, search]);

  const subtotal = cart.reduce((sum, item) => sum + Number(item.product.price) * item.quantity, 0);
  const discountValue = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - discountValue);

  function add(product: Product) {
    setCart(current => {
      const found = current.find(item => item.product.$id === product.$id);
      return found ? current.map(item => item.product.$id === product.$id ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { product, quantity: 1 }];
    });
  }
  function changeQuantity(id: string, delta: number) {
    setCart(current => current.map(item => item.product.$id === id ? { ...item, quantity: item.quantity + delta } : item).filter(item => item.quantity > 0));
  }

  async function action(payload: Record<string, unknown>) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, branch_id: branchId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر حفظ العملية.");
      setNotice("تم حفظ العملية بنجاح.");
      await load();
      return data;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر حفظ العملية.");
      return null;
    } finally { setSaving(false); }
  }

  async function openShift() {
    await action({ action: "open_shift", opening_cash: Number(openingCash) });
  }
  async function closeShift() {
    if (!shift) return;
    const result = await action({ action: "close_shift", shift_id: shift.$id, closing_cash: Number(closingCash) });
    if (result) setClosingCash("");
  }
  async function checkout() {
    if (!shift || !cart.length || saving) return;
    const pending = pendingCheckout ?? {
      key: crypto.randomUUID(),
      payload: {
        action: "invoice", shift_id: shift.$id, payment_method: payment, paid_amount: Number(paid || total),
        discount: discountValue, items: cart.map(item => ({ product_id: item.product.$id, quantity: item.quantity })),
      },
    };
    if (!pendingCheckout) setPendingCheckout(pending);
    const result = await action({ ...pending.payload, idempotency_key: pending.key });
    if (result) { setCart([]); setPaid(""); setDiscount("0"); setPendingCheckout(null); }
  }

  if (loading) return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] p-8 text-[#493a32]">جارٍ تحميل نقطة البيع…</main>;

  return (
    <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-6 text-[#493a32] sm:px-8">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold tracking-[.2em] text-[#a17b67]">BELLA ROSES · POS</p><h1 className="mt-1 text-3xl font-bold">نقطة البيع والكاشير</h1><p className="mt-1 text-sm text-[#81736a]">فواتير فعلية وورديات مرتبطة بقاعدة بيانات المنشأة.</p></div>
          <Link href="/admin/erp" className="rounded-xl border border-[#ded4cd] bg-white px-4 py-2 text-sm font-semibold">العودة لمركز ERP</Link>
        </header>

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {notice && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

        <section className="mb-6 rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div><p className="text-sm text-[#81736a]">حالة الوردية</p><div className="mt-1 flex items-center gap-2"><span className={shift ? "h-2.5 w-2.5 rounded-full bg-emerald-500" : "h-2.5 w-2.5 rounded-full bg-amber-500"} /><strong>{shift ? "وردية مفتوحة" : "لا توجد وردية مفتوحة"}</strong></div>{shift && <p className="mt-1 text-xs text-[#81736a]">بدأت {new Date(shift.opened_at).toLocaleString("ar-SA")}</p>}</div>
            {!shift ? <div className="flex flex-wrap items-end gap-2"><label className="text-sm">رصيد افتتاحي (ر.س)<input type="number" min="0" value={openingCash} onChange={e => setOpeningCash(e.target.value)} className="mt-1 block w-40 rounded-lg border border-[#ded4cd] px-3 py-2" /></label><button disabled={saving} onClick={openShift} className="rounded-lg bg-[#704d3d] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "فتح الوردية"}</button></div> :
            <div className="flex flex-wrap items-end gap-2"><label className="text-sm">النقد الفعلي عند الإغلاق<input type="number" min="0" value={closingCash} onChange={e => setClosingCash(e.target.value)} placeholder="أدخل المبلغ" className="mt-1 block w-44 rounded-lg border border-[#ded4cd] px-3 py-2" /></label><button disabled={saving || closingCash === ""} onClick={closeShift} className="rounded-lg border border-[#704d3d] px-5 py-2.5 text-sm font-bold text-[#704d3d] disabled:opacity-50">إغلاق الوردية</button></div>}
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[1fr_390px]">
          <section className="rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap gap-3"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث عن صنف…" className="min-w-[220px] flex-1 rounded-xl border border-[#e5dbd4] px-4 py-3 outline-none focus:border-[#98715c]" /><select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="rounded-xl border border-[#e5dbd4] px-3 py-3"><option value="all">كل الأقسام</option>{categories.map(category => <option key={category.$id} value={category.$id}>{category.name_ar}</option>)}</select></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {filtered.map(product => <button key={product.$id} disabled={!shift || saving || Boolean(pendingCheckout)} onClick={() => add(product)} className="rounded-xl border border-[#eee6e0] p-4 text-right transition hover:border-[#a47e68] hover:bg-[#fcfaf8] disabled:opacity-50"><span className="block font-bold">{product.name_ar}</span><span className="mt-1 block text-xs text-[#8b7b72]">{product.name_en ?? ""}</span><span className="mt-3 block font-bold text-[#805a47]">{money(Number(product.price))}</span></button>)}
              {!filtered.length && <p className="col-span-full py-12 text-center text-sm text-[#8b7b72]">لا توجد أصناف مطابقة.</p>}
            </div>
          </section>

          <aside className="h-fit rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">الفاتورة الحالية</h2>
            <div className="mt-4 max-h-72 space-y-3 overflow-auto">
              {cart.map(item => <div key={item.product.$id} className="flex items-center justify-between gap-3 border-b border-[#f0eae5] pb-3"><div className="min-w-0"><p className="truncate font-semibold">{item.product.name_ar}</p><p className="text-xs text-[#8b7b72]">{money(Number(item.product.price))}</p></div><div className="flex items-center gap-2"><button disabled={Boolean(pendingCheckout)} onClick={() => changeQuantity(item.product.$id, -1)} className="h-8 w-8 rounded-lg bg-[#f3efeb]">−</button><span className="w-5 text-center">{item.quantity}</span><button disabled={Boolean(pendingCheckout)} onClick={() => changeQuantity(item.product.$id, 1)} className="h-8 w-8 rounded-lg bg-[#f3efeb]">+</button></div><strong className="text-sm">{money(Number(item.product.price) * item.quantity)}</strong></div>)}
              {!cart.length && <p className="py-8 text-center text-sm text-[#9b8d84]">اختر الأصناف لإضافتها للفاتورة.</p>}
            </div>
            <div className="mt-4 space-y-3 border-t border-[#eee6e0] pt-4 text-sm"><div className="flex justify-between"><span>الإجمالي قبل الخصم</span><strong>{money(subtotal)}</strong></div><label className="flex items-center justify-between gap-3">الخصم<input type="number" min="0" max={subtotal} value={discount} disabled={Boolean(pendingCheckout)} onChange={e => setDiscount(e.target.value)} className="w-28 rounded-lg border border-[#ded4cd] px-2 py-1.5 text-left" /></label><div className="flex justify-between text-lg"><strong>المطلوب</strong><strong>{money(total)}</strong></div><label className="block">طريقة الدفع<select value={payment} disabled={Boolean(pendingCheckout)} onChange={e => setPayment(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="transfer">تحويل</option></select></label><label className="block">المبلغ المستلم<input type="number" min={total} value={paid} disabled={Boolean(pendingCheckout)} onChange={e => setPaid(e.target.value)} placeholder={String(total.toFixed(2))} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2" /></label><button disabled={!shift || !cart.length || saving || (!pendingCheckout && (discountValue > subtotal || Number(paid || total) < total))} onClick={checkout} className="w-full rounded-xl bg-[#704d3d] px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{saving ? "جارٍ إصدار الفاتورة…" : pendingCheckout ? "إعادة محاولة نفس الفاتورة" : "إصدار الفاتورة وتسجيل الدفع"}</button></div>
          </aside>
        </div>

        <section className="mt-6 rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">آخر الفواتير</h2><button onClick={() => void load()} className="text-sm font-semibold text-[#805a47]">تحديث البيانات</button></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="text-[#8b7b72]"><tr><th className="pb-3">رقم الفاتورة</th><th className="pb-3">التاريخ</th><th className="pb-3">الدفع</th><th className="pb-3">الإجمالي</th></tr></thead><tbody>{invoices.slice(0,12).map(invoice => <tr key={invoice.$id} className="border-t border-[#f0eae5]"><td className="py-3 font-semibold">{invoice.invoice_number}</td><td className="py-3">{new Date(invoice.issued_at).toLocaleString("ar-SA")}</td><td className="py-3">{invoice.payment_method === "cash" ? "نقدي" : invoice.payment_method === "card" ? "بطاقة" : "تحويل"}</td><td className="py-3 font-bold">{money(Number(invoice.total))}</td></tr>)}{!invoices.length && <tr><td colSpan={4} className="py-8 text-center text-[#9b8d84]">لا توجد فواتير مسجلة حتى الآن.</td></tr>}</tbody></table></div>
        </section>
      </div>
    </main>
  );
}

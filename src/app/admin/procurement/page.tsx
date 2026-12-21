"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Supplier = { $id: string; name: string; code?: string; phone?: string; email?: string; tax_number?: string; payment_terms?: string; address?: string; is_active?: boolean };
export default function ProcurementPage() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [branchId, setBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [address, setAddress] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/procurement", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) { router.replace("/admin/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر تحميل الموردين.");
      setSuppliers(data.suppliers || []);
      setBranchId(data.branchId || "");
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء التحميل."); }
    finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function addSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/procurement", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch_id: branchId, name, code, phone, email, tax_number: taxNumber, payment_terms: paymentTerms, address }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر حفظ المورد.");
      setName(""); setCode(""); setPhone(""); setEmail(""); setTaxNumber(""); setPaymentTerms(""); setAddress("");
      setNotice("تمت إضافة المورد بنجاح.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر حفظ المورد."); }
    finally { setSaving(false); }
  }

  return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-7 text-[#493a32] sm:px-8">
    <div className="mx-auto max-w-7xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold tracking-[.2em] text-[#a17b67]">BELLA ROSES · PROCUREMENT</p><h1 className="mt-1 text-3xl font-bold">المشتريات والموردون</h1><p className="mt-1 text-sm text-[#81736a]">دليل الموردين مرتبط بالمنشأة والفرع وصلاحيات المستخدم.</p></div>
        <Link href="/admin/erp" className="rounded-xl border border-[#ded4cd] bg-white px-4 py-2 text-sm font-semibold">العودة لمركز ERP</Link>
      </header>
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      <div className="grid gap-5 xl:grid-cols-[1fr_390px]">
        <section className="rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">دليل الموردين</h2><span className="rounded-full bg-[#f5eee9] px-3 py-1 text-sm">{suppliers.length} مورد</span></div>
          {loading ? <p className="py-10 text-center text-[#81736a]">جارٍ تحميل الموردين…</p> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-right text-sm"><thead className="text-[#8b7b72]"><tr><th className="pb-3">اسم المورد</th><th className="pb-3">الكود</th><th className="pb-3">الهاتف</th><th className="pb-3">البريد</th><th className="pb-3">شروط الدفع</th></tr></thead><tbody>{suppliers.map(s => <tr key={s.$id} className="border-t border-[#f0eae5]"><td className="py-3 font-semibold">{s.name}</td><td>{s.code || "—"}</td><td>{s.phone || "—"}</td><td>{s.email || "—"}</td><td>{s.payment_terms || "—"}</td></tr>)}{!suppliers.length && <tr><td colSpan={5} className="py-10 text-center text-[#9b8d84]">لا يوجد موردون مسجلون لهذا الفرع بعد.</td></tr>}</tbody></table></div>}
        </section>
        <form onSubmit={addSupplier} className="h-fit rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">إضافة مورد</h2>
          <div className="mt-4 space-y-3">
            <label className="block text-sm">اسم المورد *<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">كود المورد<input maxLength={48} value={code} onChange={e=>setCode(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
              <label className="block text-sm">رقم الهاتف<input maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            </div>
            <label className="block text-sm">البريد الإلكتروني<input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <label className="block text-sm">الرقم الضريبي<input maxLength={40} value={taxNumber} onChange={e=>setTaxNumber(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <label className="block text-sm">شروط الدفع<input maxLength={120} placeholder="نقدي، آجل 30 يومًا…" value={paymentTerms} onChange={e=>setPaymentTerms(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <label className="block text-sm">العنوان<textarea rows={2} value={address} onChange={e=>setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <button disabled={saving || !branchId} className="w-full rounded-xl bg-[#704d3d] px-4 py-3 font-bold text-white disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "حفظ المورد"}</button>
          </div>
        </form>
      </div>
      <section className="mt-5 rounded-2xl border border-[#ead8bd] bg-[#fffaf2] p-4 text-sm leading-7 text-[#72583f]">المرحلة الحالية تفعّل دليل الموردين وتخزين بياناتهم. إنشاء أوامر الشراء واعتمادها واستلام الأصناف سيُفعّل بعد استكمال دورة التوريد وربطها بحركات المخزون، حتى لا يُسجّل رصيد غير مطابق.</section>
    </div>
  </main>;
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Supplier = { $id: string; name: string; code?: string; phone?: string; email?: string; payment_terms?: string };
type InventoryItem = { $id: string; name: string; sku?: string; unit?: string; stock_on_hand?: number };
type PurchaseOrder = { $id: string; order_number: string; supplier_name: string; status: string; total: number; $createdAt?: string };
type DraftLine = { inventory_item_id: string; quantity: string; unit_cost: string };
type ReceiveLine = { $id: string; item_name_snapshot: string; unit_snapshot: string; quantity_ordered: number; quantity_received: number; receive_now: string };
const money = (value: number) => new Intl.NumberFormat("ar-SA", { style: "currency", currency: "SAR" }).format(value || 0);
export default function ProcurementPage() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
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
  const [supplierId, setSupplierId] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([{ inventory_item_id: "", quantity: "1", unit_cost: "0" }]);
  const [taxRate, setTaxRate] = useState("15");
  const [orderNotes, setOrderNotes] = useState("");
  const [expectedAt, setExpectedAt] = useState("");
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<ReceiveLine[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [receiptRequestId, setReceiptRequestId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [supplierResponse, inventoryResponse, orderResponse] = await Promise.all([
        fetch("/api/admin/procurement", { cache: "no-store" }),
        fetch("/api/admin/inventory", { cache: "no-store" }),
        fetch("/api/admin/procurement/orders", { cache: "no-store" }),
      ]);
      if ([supplierResponse, inventoryResponse, orderResponse].some(r => r.status === 401 || r.status === 403)) { router.replace("/admin/login"); return; }
      const [supplierData, inventoryData, orderData] = await Promise.all([supplierResponse.json(), inventoryResponse.json(), orderResponse.json()]);
      if (!supplierResponse.ok) throw new Error(supplierData.error || "تعذّر تحميل الموردين.");
      setSuppliers(supplierData.suppliers || []);
      setBranchId(supplierData.branchId || "");
      setItems(inventoryData.items || []);
      setOrders(orderData.orders || []);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء التحميل."); }
    finally { setLoading(false); }
  }, [router]);
  useEffect(() => { void load(); }, [load]);

  async function approveOrder(order: PurchaseOrder) {
    if (!window.confirm(`اعتماد أمر الشراء ${order.order_number}؟`)) return;
    setActionBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/procurement/orders/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve", branch_id: branchId, order_id: order.$id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر اعتماد الأمر.");
      setNotice(data.message || "تم اعتماد أمر الشراء."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر اعتماد الأمر."); }
    finally { setActionBusy(false); }
  }
  async function openReceiving(order: PurchaseOrder) {
    setActionBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/procurement/orders?order_id=${encodeURIComponent(order.$id)}&branch_id=${encodeURIComponent(branchId)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر تحميل بنود الأمر.");
      setReceivingOrder(order);
      setReceiptRequestId(crypto.randomUUID());
      setReceiveLines((data.items || []).map((line: Record<string, unknown>) => ({ $id: String(line.$id), item_name_snapshot: String(line.item_name_snapshot), unit_snapshot: String(line.unit_snapshot), quantity_ordered: Number(line.quantity_ordered), quantity_received: Number(line.quantity_received || 0), receive_now: "" })));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر تحميل بنود الأمر."); }
    finally { setActionBusy(false); }
  }
  async function submitReceiving(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!receivingOrder) return;
    const picked = receiveLines.filter(line => Number(line.receive_now) > 0);
    if (!picked.length) { setError("أدخل كمية مستلمة لصنف واحد على الأقل."); return; }
    if (picked.length > 25) { setError("يمكن تسجيل 25 بندًا كحد أقصى في سند الاستلام الواحد."); return; }
    setActionBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/procurement/orders/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "receive", branch_id: branchId, order_id: receivingOrder.$id, receipt_id: receiptRequestId, items: picked.map(line => ({ line_id: line.$id, quantity: Number(line.receive_now) })) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر تسجيل الاستلام.");
      setNotice(data.message || "تم تسجيل الاستلام.");
      setReceivingOrder(null); setReceiveLines([]); setReceiptRequestId(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر تسجيل الاستلام."); }
    finally { setActionBusy(false); }
  }
  async function addSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/procurement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ branch_id: branchId, name, code, phone, email, tax_number: taxNumber, payment_terms: paymentTerms, address }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر حفظ المورد.");
      setName(""); setCode(""); setPhone(""); setEmail(""); setTaxNumber(""); setPaymentTerms(""); setAddress("");
      setNotice("تمت إضافة المورد بنجاح."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر حفظ المورد."); }
    finally { setSaving(false); }
  }
  function updateLine(index: number, key: keyof DraftLine, value: string) {
    setDraftLines(current => current.map((line, i) => i === index ? { ...line, [key]: value } : line));
  }
  async function createOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      if (!supplierId) throw new Error("اختر المورد أولًا.");
      if (draftLines.some(line => !line.inventory_item_id || Number(line.quantity) <= 0 || Number(line.unit_cost) < 0)) throw new Error("أكمل الصنف والكمية والتكلفة لكل بند.");
      const response = await fetch("/api/admin/procurement/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ branch_id: branchId, supplier_id: supplierId, items: draftLines.map(line => ({ inventory_item_id: line.inventory_item_id, quantity: Number(line.quantity), unit_cost: Number(line.unit_cost) })), tax_rate: Number(taxRate), notes: orderNotes, expected_at: expectedAt || undefined }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذّر إنشاء أمر الشراء.");
      setNotice(`تم إنشاء أمر الشراء ${data.order.order_number} كمسودة.`);
      setDraftLines([{ inventory_item_id: "", quantity: "1", unit_cost: "0" }]); setOrderNotes(""); setExpectedAt(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر إنشاء أمر الشراء."); }
    finally { setSaving(false); }
  }

  return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-7 text-[#493a32] sm:px-8">
    <div className="mx-auto max-w-7xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold tracking-[.2em] text-[#a17b67]">BELLA ROSES · PROCUREMENT</p><h1 className="mt-1 text-3xl font-bold">المشتريات والموردون</h1><p className="mt-1 text-sm text-[#81736a]">دليل الموردين وأوامر الشراء المرتبطة بمخزون الفرع.</p></div>
        <Link href="/admin/erp" className="rounded-xl border border-[#ded4cd] bg-white px-4 py-2 text-sm font-semibold">العودة لمركز ERP</Link>
      </header>
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {receivingOrder && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="receive-title">
        <form onSubmit={submitReceiving} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-3"><div><h2 id="receive-title" className="text-xl font-bold">استلام أمر الشراء</h2><p className="mt-1 text-sm text-[#81736a]">{receivingOrder.order_number} · {receivingOrder.supplier_name}</p></div><button type="button" onClick={()=>{setReceivingOrder(null);setReceiveLines([]);}} className="rounded-lg border border-[#ded4cd] px-3 py-2 text-sm">إغلاق</button></div>
          <p className="my-4 rounded-lg bg-[#faf7f4] p-3 text-sm leading-6 text-[#72583f]">أدخل الكميات التي وصلت فعليًا فقط. سيتم تحديث المخزون وسجل الحركة وأمر الشراء معًا بعد حفظ السند.</p>
          <div className="space-y-3">{receiveLines.map((line,index)=>{const remaining=Math.max(0,line.quantity_ordered-line.quantity_received);return <div key={line.$id} className="grid grid-cols-[1fr_110px] items-center gap-3 rounded-xl border border-[#eee7e1] p-3"><div><p className="font-semibold">{line.item_name_snapshot}</p><p className="text-xs text-[#81736a]">المطلوب {line.quantity_ordered} · المستلم {line.quantity_received} · المتبقي {remaining} {line.unit_snapshot}</p></div><label className="text-xs">الكمية الآن<input type="number" min="0" max={remaining} step="0.001" value={line.receive_now} onChange={e=>setReceiveLines(current=>current.map((item,i)=>i===index?{...item,receive_now:e.target.value}:item))} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-2 py-2 text-sm" /></label></div>})}</div>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={()=>{setReceivingOrder(null);setReceiveLines([]);}} className="rounded-lg border border-[#ded4cd] px-4 py-2 text-sm">إلغاء</button><button disabled={actionBusy||!receiveLines.some(line=>Number(line.receive_now)>0)} className="rounded-lg bg-[#704d3d] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{actionBusy?"جارٍ تسجيل الاستلام…":"حفظ سند الاستلام"}</button></div>
        </form>
      </div>}
      <section className="mb-5 rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">أوامر الشراء</h2><span className="rounded-full bg-[#f5eee9] px-3 py-1 text-sm">{orders.length} أمر</span></div>
        {loading ? <p className="py-6 text-center text-[#81736a]">جارٍ تحميل البيانات…</p> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-right text-sm"><thead className="text-[#8b7b72]"><tr><th className="pb-3">رقم الأمر</th><th className="pb-3">المورد</th><th className="pb-3">التاريخ</th><th className="pb-3">الإجمالي</th><th className="pb-3">الحالة</th></tr></thead><tbody>{orders.map(order => <tr key={order.$id} className="border-t border-[#f0eae5]"><td className="py-3 font-semibold">{order.order_number}</td><td>{order.supplier_name}</td><td>{order.$createdAt ? new Date(order.$createdAt).toLocaleDateString("ar-SA") : "—"}</td><td>{money(order.total)}</td><td><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800">{({draft:"مسودة",approved:"معتمد",partially_received:"استلام جزئي",received:"مستلم",cancelled:"ملغي"} as Record<string,string>)[order.status] || order.status}</span>{order.status === "draft" && <button type="button" disabled={actionBusy} onClick={()=>void approveOrder(order)} className="rounded-lg bg-[#704d3d] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">اعتماد</button>}{["approved","partially_received"].includes(order.status) && <button type="button" disabled={actionBusy} onClick={()=>void openReceiving(order)} className="rounded-lg border border-[#bca99c] px-3 py-1.5 text-xs font-semibold disabled:opacity-50">تسجيل استلام</button>}</div></td></tr>)}{!orders.length && <tr><td colSpan={5} className="py-8 text-center text-[#9b8d84]">لا توجد أوامر شراء حتى الآن.</td></tr>}</tbody></table></div>}
      </section>
      <div className="grid gap-5 xl:grid-cols-2">
        <form onSubmit={createOrder} className="rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">إنشاء أمر شراء</h2>
          <p className="mt-1 text-xs text-[#81736a]">يُحفظ الأمر كمسودة ولا يغيّر رصيد المخزون قبل الاستلام الفعلي.</p>
          <div className="mt-4 space-y-3">
            <label className="block text-sm">المورد *
              <select required value={supplierId} onChange={e=>setSupplierId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] bg-white px-3 py-2"><option value="">اختر المورد</option>{suppliers.map(s=><option key={s.$id} value={s.$id}>{s.name}</option>)}</select>
            </label>
            <div className="space-y-2">
              {draftLines.map((line,index)=><div key={index} className="rounded-xl bg-[#faf8f6] p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_100px_120px_auto]">
                  <label className="text-xs">الصنف
                    <select required value={line.inventory_item_id} onChange={e=>updateLine(index,"inventory_item_id",e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] bg-white px-2 py-2 text-sm"><option value="">اختر الصنف</option>{items.map(item=><option key={item.$id} value={item.$id}>{item.name} · {item.unit || "وحدة"}</option>)}</select>
                  </label>
                  <label className="text-xs">الكمية<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>updateLine(index,"quantity",e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-2 py-2 text-sm"/></label>
                  <label className="text-xs">سعر الوحدة (ر.س)<input required type="number" min="0" step="0.01" value={line.unit_cost} onChange={e=>updateLine(index,"unit_cost",e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-2 py-2 text-sm"/></label>
                  <button type="button" disabled={draftLines.length===1} onClick={()=>setDraftLines(lines=>lines.filter((_,i)=>i!==index))} className="self-end rounded-lg border border-[#e3d8d0] px-3 py-2 text-xs disabled:opacity-40">حذف</button>
                </div>
              </div>)}
              <button type="button" onClick={()=>setDraftLines(lines=>[...lines,{inventory_item_id:"",quantity:"1",unit_cost:"0"}])} className="rounded-lg border border-dashed border-[#bca99c] px-3 py-2 text-sm">+ إضافة صنف</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">الضريبة %<input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={e=>setTaxRate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
              <label className="text-sm">تاريخ التوريد المتوقع<input type="date" value={expectedAt} onChange={e=>setExpectedAt(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            </div>
            <label className="block text-sm">ملاحظات<textarea rows={2} value={orderNotes} onChange={e=>setOrderNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2"/></label>
            <button disabled={saving || !branchId || !suppliers.length || !items.length} className="w-full rounded-xl bg-[#704d3d] px-4 py-3 font-bold text-white disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "حفظ أمر الشراء كمسودة"}</button>
            {!items.length && <p className="text-xs text-amber-700">أضف أصناف المخزون أولًا حتى تتمكن من إنشاء أمر شراء.</p>}
          </div>
        </form>
        <div className="space-y-5">
          <form onSubmit={addSupplier} className="rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">إضافة مورد جديد</h2>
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
          <section className="rounded-2xl border border-[#ead8bd] bg-[#fffaf2] p-4 text-sm leading-7 text-[#72583f]">اعتمد أمر الشراء أولًا، ثم سجّل الكميات المستلمة. كل سند استلام يحدّث رصيد المخزون وحركة الصنف وأمر الشراء داخل معاملة واحدة.</section>
        </div>
      </div>
    </div>
  </main>;
}

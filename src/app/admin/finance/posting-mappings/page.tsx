"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Account = { $id: string; name: string; account_type: string; is_active: boolean };
type Spec = { key: string; label: string; types: string[] };
const typeLabels: Record<string,string> = { cash:"نقدي", bank:"بنكي", card_clearing:"تسويات بطاقات", payable:"ذمم دائنة", revenue:"إيرادات", expense:"مصروفات", inventory_asset:"أصل مخزون" };
export default function PostingMappingsPage() {
  const router = useRouter();
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [specs,setSpecs]=useState<Spec[]>([]);
  const [values,setValues]=useState<Record<string,string>>({});
  const [branch,setBranch]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  async function load() {
    setLoading(true); setError("");
    try {
      const response=await fetch("/api/admin/finance/posting-mappings",{cache:"no-store"});
      if(response.status===401||response.status===403){router.replace("/admin/login");return;}
      const data=await response.json(); if(!response.ok)throw new Error(data.error||"تعذّر تحميل الإعدادات");
      setAccounts(data.accounts||[]);setSpecs(data.specs||[]);setValues(data.mappings||{});setBranch(data.branchId||"");
    } catch(e){setError(e instanceof Error?e.message:"حدث خطأ أثناء التحميل");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  async function save(){
    setSaving(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/admin/finance/posting-mappings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch_id:branch,mappings:values})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذّر الحفظ");
      setNotice(data.message||"تم الحفظ");await load();
    }catch(e){setError(e instanceof Error?e.message:"تعذّر حفظ الإعدادات");}
    finally{setSaving(false);}
  }
  if(loading)return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] p-8">جارٍ تحميل إعدادات الحسابات…</main>;
  return <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-7 text-[#493a32] sm:px-8"><div className="mx-auto max-w-5xl">
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold tracking-[.2em] text-[#a17b67]">BELLA ROSES · ACCOUNTING SETUP</p><h1 className="mt-1 text-3xl font-bold">ربط حسابات الترحيل التلقائي</h1><p className="mt-2 text-sm text-[#81736a]">حدد حساب دفتر الأستاذ لكل نوع عملية في الفرع الحالي.</p></div><Link href="/admin/finance" className="rounded-xl border border-[#ded4cd] bg-white px-4 py-2 text-sm font-semibold">العودة للمالية</Link></header>
    {error&&<div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice&&<div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <section className="mb-5 rounded-2xl border border-[#e8ded7] bg-white p-5"><h2 className="text-lg font-bold">حسابات العمليات</h2><p className="mb-4 mt-1 text-sm text-[#81736a]">لا يتم اختيار الحسابات تلقائيًا؛ يجب تحديدها صراحةً حتى لا تُرحّل العمليات إلى حساب خاطئ.</p>
      <div className="grid gap-4 md:grid-cols-2">{specs.map(spec=><label key={spec.key} className="block rounded-xl border border-[#eee6e0] p-4"><span className="mb-2 block font-semibold">{spec.label}</span><span className="mb-2 block text-xs text-[#8b7b72]">النوع المطلوب: {spec.types.map(t=>typeLabels[t]||t).join(" / ")}</span><select value={values[spec.key]||""} onChange={e=>setValues(v=>({...v,[spec.key]:e.target.value}))} className="w-full rounded-lg border border-[#ded4cd] bg-white px-3 py-2"><option value="">اختر الحساب</option>{accounts.filter(a=>spec.types.includes(a.account_type)).map(a=><option key={a.$id} value={a.$id}>{a.name}</option>)}</select></label>)}</div>
    </section>
    <div className="flex flex-wrap items-center gap-3"><button disabled={saving||!Object.keys(values).length} onClick={()=>void save()} className="rounded-xl bg-[#704d3d] px-6 py-3 font-bold text-white disabled:opacity-50">{saving?"جارٍ الحفظ…":"حفظ إعدادات الترحيل"}</button><span className="text-sm text-[#81736a]">يتم التحقق من نوع الحساب وملكيته للفرع قبل الحفظ.</span></div>
    <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">تنبيه: هذه الشاشة تحفظ خريطة الحسابات فقط. ربط إنشاء القيود داخل معاملات البيع والاستلام واعتماد الرواتب هو الخطوة التالية، ولن تُنشأ قيود تلقائية قبل اكتمال هذا الربط البرمجي.</p>
  </div></main>;
}

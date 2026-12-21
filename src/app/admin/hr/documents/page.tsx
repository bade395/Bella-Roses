"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Employee = { $id: string; full_name: string; employee_code: string; employment_status: string };
type Document = { $id: string; file_id: string; file_name: string; mime_type: string; document_type: string; notes?: string; $createdAt?: string };
const labels: Record<string, string> = { contract: "عقد عمل", identity: "هوية / إقامة", certificate: "شهادة", medical: "مستند طبي", other: "أخرى" };

export default function EmployeeDocumentsPage() {
  const router = useRouter();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branch, setBranch] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [documents, setDocuments] = useState<Document[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState("contract");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/hr", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) { router.replace("/admin/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل الموظفين.");
      setEmployees(data.employees ?? []);
      setBranch(data.branchId ?? "");
      setEmployeeId(current => current || data.employees?.[0]?.$id || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ.");
    } finally { setLoading(false); }
  }, [router]);

  const loadDocuments = useCallback(async () => {
    if (!employeeId || !branch) { setDocuments([]); return; }
    try {
      const response = await fetch("/api/admin/hr/documents?employee_id=" + encodeURIComponent(employeeId) + "&branch_id=" + encodeURIComponent(branch), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر تحميل المستندات.");
      setDocuments(data.documents ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر تحميل المستندات.");
    }
  }, [employeeId, branch]);

  useEffect(() => { void loadEmployees(); }, [loadEmployees]);
  useEffect(() => { void loadDocuments(); }, [loadDocuments]);

  async function upload() {
    if (!file || !employeeId || !branch) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("employee_id", employeeId);
      body.set("branch_id", branch);
      body.set("document_type", documentType);
      body.set("notes", notes);
      const response = await fetch("/api/admin/hr/documents", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر رفع المستند.");
      setNotice(data.message ?? "تم رفع المستند.");
      setFile(null); setNotes("");
      const input = document.getElementById("employee-document-file") as HTMLInputElement | null;
      if (input) input.value = "";
      await loadDocuments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر رفع المستند.");
    } finally { setBusy(false); }
  }

  const selected = employees.find(employee => employee.$id === employeeId);
  return (
    <main dir="rtl" className="min-h-screen bg-[#f7f5f2] px-4 py-7 text-[#493a32] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold tracking-[.2em] text-[#a17b67]">BELLA ROSES · HR DOCUMENTS</p><h1 className="mt-1 text-3xl font-bold">ملفات ومستندات الموظفين</h1><p className="mt-1 text-sm text-[#81736a]">تخزين خاص مع صلاحيات وصول مرتبطة بالمؤسسة والفرع.</p></div>
          <Link href="/admin/hr" className="rounded-xl border border-[#ded4cd] bg-white px-4 py-2 text-sm font-semibold">العودة للموارد البشرية</Link>
        </header>
        {error ? <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div> : null}
        {notice ? <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div> : null}
        <section className="rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">رفع مستند جديد</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm">الموظف
              <select value={employeeId} onChange={event => setEmployeeId(event.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] bg-white px-3 py-3">
                {employees.map(employee => <option key={employee.$id} value={employee.$id}>{employee.full_name} · {employee.employee_code}</option>)}
              </select>
            </label>
            <label className="text-sm">نوع المستند
              <select value={documentType} onChange={event => setDocumentType(event.target.value)} className="mt-1 w-full rounded-lg border border-[#ded4cd] bg-white px-3 py-3">
                <option value="contract">عقد عمل</option><option value="identity">هوية / إقامة</option><option value="certificate">شهادة</option><option value="medical">مستند طبي</option><option value="other">أخرى</option>
              </select>
            </label>
            <label className="text-sm md:col-span-2">الملف (PDF أو JPG أو PNG، حتى 10 ميجابايت)
              <input id="employee-document-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={event => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-[#ded4cd] bg-white px-3 py-3" />
            </label>
            <label className="text-sm md:col-span-2">ملاحظات
              <textarea value={notes} onChange={event => setNotes(event.target.value)} rows={2} maxLength={1000} className="mt-1 w-full rounded-lg border border-[#ded4cd] px-3 py-2" />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#81736a]">{selected ? "الموظف المحدد: " + selected.full_name : "اختر موظفًا أولًا."} · المستندات لا تُعرض للعامة.</p>
            <button type="button" disabled={busy || loading || !file || !employeeId} onClick={() => void upload()} className="rounded-xl bg-[#704d3d] px-6 py-3 font-bold text-white disabled:opacity-50">{busy ? "جارٍ رفع المستند..." : "رفع وحفظ المستند"}</button>
          </div>
        </section>
        <section className="mt-5 rounded-2xl border border-[#e8ded7] bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">أرشيف المستندات</h2><p className="text-sm text-[#81736a]">{selected?.full_name ?? "اختر موظفًا لعرض ملفاته"}</p></div><button type="button" onClick={() => void loadDocuments()} className="rounded-lg border border-[#ded4cd] px-3 py-2 text-sm font-semibold">تحديث</button></div>
          {loading ? <p className="py-8 text-center text-sm text-[#81736a]">جارٍ تحميل البيانات...</p> : documents.length === 0 ? <p className="py-8 text-center text-sm text-[#81736a]">لا توجد مستندات محفوظة لهذا الموظف.</p> : (
            <div className="divide-y divide-[#f0eae5]">
              {documents.map(document => (
                <div key={document.$id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0"><p className="font-semibold">{document.file_name}</p><p className="mt-1 text-xs text-[#81736a]">{labels[document.document_type] ?? document.document_type} · {document.mime_type}</p>{document.notes ? <p className="mt-1 text-xs text-[#81736a]">{document.notes}</p> : null}</div>
                  <a href={"/api/admin/hr/documents/" + encodeURIComponent(document.file_id) + "?branch_id=" + encodeURIComponent(branch)} className="shrink-0 rounded-lg border border-[#bca99c] px-4 py-2 text-sm font-bold text-[#704d3d]">تنزيل الملف ↓</a>
                </div>
              ))}
            </div>
          )}
        </section>
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">تنبيه: هذا الأرشيف مخصص للمستندات الإدارية. تجنب رفع بيانات لا تحتاجها جهة العمل، وامنح صلاحية الموارد البشرية للموظفين المخولين فقط.</p>
      </div>
    </main>
  );
}

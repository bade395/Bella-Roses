import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const BUCKET = "employee_documents";
type Row = Record<string, unknown>;
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const q = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._-]{1,36}$/.test(v);

async function db(path: string, init: RequestInit = {}) {
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
  const response = await fetch(APPWRITE_ENDPOINT + path, {
    ...init,
    headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as Row;
  if (!response.ok) {
    const error = new Error(typeof payload.message === "string" ? payload.message : "APPWRITE");
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload;
}

async function employeeFor(id: string, tenant: string, branch: string) {
  const queries = [q("equal", "tenant_id", [tenant]), q("equal", "branch_id", [branch]), q("equal", "$id", [id]), q("limit", undefined, [1])];
  const result = await db("/tablesdb/" + DB + "/tables/employees/rows?" + queries.map(value => "queries[]=" + encodeURIComponent(value)).join("&"));
  return Array.isArray(result.rows) ? result.rows[0] as Row | undefined : undefined;
}

async function listDocuments(employeeId: string, tenant: string, branch: string) {
  const queries = [q("equal", "tenant_id", [tenant]), q("equal", "branch_id", [branch]), q("equal", "employee_id", [employeeId]), q("orderDesc", "$createdAt"), q("limit", undefined, [100])];
  const result = await db("/tablesdb/" + DB + "/tables/employee_documents/rows?" + queries.map(value => "queries[]=" + encodeURIComponent(value)).join("&"));
  return Array.isArray(result.rows) ? result.rows as Row[] : [];
}

function validOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

export async function GET(request: Request) {
  const staff = await getStaffUser("hr.read");
  if (!staff) return fail("لا تملك صلاحية عرض ملفات الموظفين.", 403);
  const params = new URL(request.url).searchParams;
  const employeeId = params.get("employee_id") ?? "";
  const branch = params.get("branch_id") ?? staff.branchIds[0];
  if (!validId(employeeId) || !branch || !staff.branchIds.includes(branch)) return fail("بيانات الموظف أو الفرع غير صالحة.");
  try {
    if (!await employeeFor(employeeId, staff.tenantId, branch)) return fail("الموظف غير موجود.", 404);
    const documents = await listDocuments(employeeId, staff.tenantId, branch);
    return NextResponse.json({ documents: documents.map(row => ({ $id: row.$id, ...((row.data && typeof row.data === "object") ? row.data as Row : row) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[hr documents] list", error);
    return fail("تعذّر تحميل ملفات الموظف.", 502);
  }
}

export async function POST(request: Request) {
  if (!validOrigin(request)) return fail("مصدر الطلب غير موثوق.", 403);
  const staff = await getStaffUser("hr.manage");
  if (!staff || staff.readOnly) return fail("لا تملك صلاحية رفع مستندات الموظفين.", 403);
  const form = await request.formData();
  const employeeId = String(form.get("employee_id") ?? "");
  const branch = String(form.get("branch_id") ?? "");
  const documentType = String(form.get("document_type") ?? "");
  const notes = String(form.get("notes") ?? "").slice(0, 1000);
  const file = form.get("file");
  if (!validId(employeeId) || !staff.branchIds.includes(branch) || !(file instanceof File)) return fail("بيانات المستند غير مكتملة.");
  if (!["contract", "identity", "certificate", "medical", "other"].includes(documentType)) return fail("نوع المستند غير صالح.");
  if (file.size < 1 || file.size > 10 * 1024 * 1024) return fail("حجم الملف يجب ألا يتجاوز 10 ميجابايت.");
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const allowed = new Set(["pdf", "jpg", "jpeg", "png"]);
  if (!allowed.has(extension)) return fail("الصيغ المسموحة: PDF وJPG وPNG.");
  try {
    if (!await employeeFor(employeeId, staff.tenantId, branch)) return fail("الموظف غير موجود في هذا الفرع.", 404);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isPdf = bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    const mime = isPdf ? "application/pdf" : isJpeg ? "image/jpeg" : isPng ? "image/png" : "";
    if (!mime || (extension === "pdf" && !isPdf) || (["jpg", "jpeg"].includes(extension) && !isJpeg) || (extension === "png" && !isPng)) return fail("محتوى الملف لا يطابق نوعه المسموح.");
    const fileId = randomUUID();
    const safeName = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 150) || "document." + extension;
    const upload = new FormData();
    upload.set("fileId", fileId);
    upload.set("file", new Blob([bytes], { type: mime }), safeName);
    const key = process.env.APPWRITE_API_KEY;
    if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) throw new Error("CONFIG");
    const storageResponse = await fetch(APPWRITE_ENDPOINT + "/storage/buckets/" + BUCKET + "/files", {
      method: "POST",
      headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key },
      body: upload,
      cache: "no-store",
    });
    const storagePayload = await storageResponse.json().catch(() => ({})) as Row;
    if (!storageResponse.ok) throw new Error(typeof storagePayload.message === "string" ? storagePayload.message : "STORAGE_UPLOAD");
    try {
      const metadata = {
        tenant_id: staff.tenantId, branch_id: branch, employee_id: employeeId, file_id: fileId,
        file_name: safeName, mime_type: mime, document_type: documentType, uploaded_by: staff.id, notes,
      };
      const row = await db("/tablesdb/" + DB + "/tables/employee_documents/rows", {
        method: "POST", body: JSON.stringify({ rowId: randomUUID(), data: metadata }),
      });
      return NextResponse.json({ document: { $id: row.$id, ...metadata }, message: "تم رفع المستند وحفظه بشكل خاص." }, { status: 201 });
    } catch (error) {
      await fetch(APPWRITE_ENDPOINT + "/storage/buckets/" + BUCKET + "/files/" + fileId, {
        method: "DELETE", headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key },
      }).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("[hr documents] upload", error);
    return fail("تعذّر رفع المستند. تحقق من إعدادات التخزين وحاول مرة أخرى.", 502);
  }
}

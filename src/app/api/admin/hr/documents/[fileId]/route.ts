import { NextResponse } from "next/server";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
const BUCKET = "employee_documents";
type Row = Record<string, unknown>;
const fail = (message: string, status = 404) => NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
const q = (method: string, attribute?: string, values?: unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });

export async function GET(request: Request, context: { params: Promise<{ fileId: string }> }) {
  const staff = await getStaffUser("hr.read");
  if (!staff) return fail("لا تملك صلاحية تنزيل ملفات الموظفين.", 403);
  const { fileId } = await context.params;
  if (!/^[A-Za-z0-9._-]{1,36}$/.test(fileId)) return fail("المستند غير موجود.");
  const branch = new URL(request.url).searchParams.get("branch_id") ?? staff.branchIds[0];
  if (!branch || !staff.branchIds.includes(branch)) return fail("الفرع غير مصرح به.", 403);
  const queries = [q("equal", "tenant_id", [staff.tenantId]), q("equal", "branch_id", [branch]), q("equal", "file_id", [fileId]), q("limit", undefined, [1])];
  const key = process.env.APPWRITE_API_KEY;
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !key) return fail("خدمة الملفات غير مهيأة.", 503);
  try {
    const metadataResponse = await fetch(APPWRITE_ENDPOINT + "/tablesdb/" + DB + "/tables/employee_documents/rows?" + queries.map(value => "queries[]=" + encodeURIComponent(value)).join("&"), {
      headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key }, cache: "no-store",
    });
    const metadata = await metadataResponse.json().catch(() => ({})) as Row;
    const rows = Array.isArray(metadata.rows) ? metadata.rows as Row[] : [];
    if (!metadataResponse.ok || !rows.length) return fail("المستند غير موجود.");
    const fileResponse = await fetch(APPWRITE_ENDPOINT + "/storage/buckets/" + BUCKET + "/files/" + fileId + "/download", {
      headers: { "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": key }, cache: "no-store",
    });
    if (!fileResponse.ok || !fileResponse.body) return fail("تعذّر تنزيل المستند.", 502);
    const row = rows[0];
    const data = row.data && typeof row.data === "object" ? row.data as Row : row;
    const filename = String(data.file_name ?? "employee-document").replace(/[\\r\\n"]/g, "_");
    return new Response(fileResponse.body, {
      headers: {
        "Content-Type": String(data.mime_type ?? "application/octet-stream"),
        "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(filename),
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[hr documents] download", error);
    return fail("تعذّر تنزيل المستند.", 502);
  }
}

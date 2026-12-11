import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";

const DB = process.env.BADE3_CORE_DATABASE_ID ?? process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "bella_roses";
export const ADMIN_SHARE_COOKIE = "bella_admin_share";

export function hashShareToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function createShareToken() {
  return randomBytes(32).toString("base64url");
}
export async function getShareSettings(tenantId: string): Promise<{enabled:boolean; tokenHash:string|null}> {
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !process.env.APPWRITE_API_KEY) throw new Error("SHARE_STORAGE_CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}/tablesdb/${DB}/tables/tenant_settings/rows/${encodeURIComponent(tenantId)}`, {
    headers: {"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":process.env.APPWRITE_API_KEY},
    cache:"no-store",
  });
  if (!response.ok) throw new Error("SHARE_SETTINGS_UNAVAILABLE");
  const row = await response.json() as {data?:Record<string,unknown>};
  const data = row.data ?? {};
  return {enabled:data.share_enabled===true,tokenHash:typeof data.share_token_hash==="string"?data.share_token_hash:null};
}
export async function updateShareSettings(tenantId:string,data:{share_enabled?:boolean;share_token_hash?:string|null}) {
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !process.env.APPWRITE_API_KEY) throw new Error("SHARE_STORAGE_CONFIG");
  const response = await fetch(`${APPWRITE_ENDPOINT}/tablesdb/${DB}/tables/tenant_settings/rows/${encodeURIComponent(tenantId)}`, {
    method:"PATCH",
    headers: {"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":process.env.APPWRITE_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({data}),
    cache:"no-store",
  });
  if (!response.ok) throw new Error("SHARE_SETTINGS_UPDATE_FAILED");
}
export async function validateShareToken(tenantId:string,token:string) {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return false;
  const settings=await getShareSettings(tenantId);
  if (!settings.enabled || !settings.tokenHash) return false;
  const actual=Buffer.from(hashShareToken(token),"hex");
  const expected=Buffer.from(settings.tokenHash,"hex");
  return actual.length===expected.length && (await import("node:crypto")).timingSafeEqual(actual,expected);
}

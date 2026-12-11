import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { getStaffContext } from "@/lib/staff-permissions";
import { ADMIN_SHARE_COOKIE, createShareToken, getShareSettings, hashShareToken, updateShareSettings } from "@/lib/admin-share";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function sameOrigin(request: Request) { const origin=request.headers.get("origin"); return Boolean(origin && origin===new URL(request.url).origin); }\n\nasync function owner() {
  const staff=await getStaffContext();
  if (!staff || staff.readOnly || staff.role!=="owner") return null;
  return staff;
}
export async function GET() {
  const staff=await owner();
  if (!staff) return NextResponse.json({error:"غير مصرح."},{status:403});
  const settings=await getShareSettings(staff.tenantId);
  return NextResponse.json({enabled:settings.enabled},{headers:{"Cache-Control":"no-store"}});
}
export async function POST() {
  const staff=await owner();
  if (!staff) return NextResponse.json({error:"غير مصرح."},{status:403});
  const token=createShareToken();
  await updateShareSettings(staff.tenantId,{share_enabled:true,share_token_hash:hashShareToken(token)});
  const incoming=await headers();
  const host=incoming.get("x-forwarded-host")??incoming.get("host");
  const protocol=incoming.get("x-forwarded-proto")??"https";
  const base=host?`${protocol}://${host}`: "https://bella-roses.bade3.com";
  return NextResponse.json({enabled:true,url:`${base}/share/${token}`},{headers:{"Cache-Control":"no-store"}});
}
export async function DELETE() {
  const staff=await owner();
  if (!staff) return NextResponse.json({error:"غير مصرح."},{status:403});
  await updateShareSettings(staff.tenantId,{share_enabled:false,share_token_hash:null});
  const cookieStore=await cookies();
  cookieStore.delete(ADMIN_SHARE_COOKIE);
  return NextResponse.json({enabled:false},{headers:{"Cache-Control":"no-store"}});
}

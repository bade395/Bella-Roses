import { NextRequest, NextResponse } from "next/server";
import { resolveTenantForHost } from "@/lib/bade3/appwrite-platform-store";
import { ADMIN_SHARE_COOKIE, validateShareToken } from "@/lib/admin-share";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest,{params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  const host=request.headers.get("x-forwarded-host")??request.headers.get("host");
  const tenant=host?await resolveTenantForHost(host).catch(()=>null):null;
  if (!tenant || tenant.status!=="active" || !(await validateShareToken(tenant.id,token).catch(()=>false))) {
    return new NextResponse("رابط المشاهدة غير صالح أو تم إيقافه.",{status:404,headers:{"Cache-Control":"no-store"}});
  }
  const response=NextResponse.redirect(new URL("/admin",request.url));
  response.cookies.set(ADMIN_SHARE_COOKIE,token,{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:60*60*12});
  response.headers.set("Cache-Control","no-store");
  response.headers.set("Referrer-Policy","no-referrer");
  return response;
}

import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const shareSession = request.cookies.has("bella_admin_share");
  if (shareSession && !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) {
    return NextResponse.json({ error: "جلسة المشاهدة تسمح بالقراءة فقط." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/admin/:path*"],
};

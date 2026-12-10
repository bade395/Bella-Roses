import { NextResponse } from "next/server";
import { getStaffUser } from "@/lib/staff-permissions";
import pdfParse from "pdf-parse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PDF_SIZE = 10 * 1024 * 1024;
const MAX_ITEMS = 300;

function normalizeDigits(value: string) {
  return value.replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
}

function parseMenuLines(text: string) {
  const rows: Array<{ name: string; price: number; category_name: string }> = [];
  let category = "";
  const lines = text.replace(/\r/g, "\n").split("\n").map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  for (const rawLine of lines) {
    const line = normalizeDigits(rawLine).replace(/[،]/g, ",");
    const match = line.match(/(?:^|\s)(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:ر\.س|ر\.س\.|SAR|SR|ريال|جنيه|EGP|AED|د\.إ)?\s*$/i);
    if (!match) {
      if (line.length <= 90 && !/^\d+$/.test(line) && !/^(page|صفحة)\s*\d+/i.test(line)) category = line;
      continue;
    }
    const price = Number(match[1].replace(",", "."));
    const name = line.slice(0, line.lastIndexOf(match[1])).trim()
      .replace(/[|•·–—-]+$/g, "").trim();
    const cleanName = name.replace(/\s+/g, " ").replace(/[|•·]+/g, " ").trim();
    if (!cleanName || cleanName.length > 160 || !Number.isFinite(price) || price < 0 || price > 1000000) continue;
    rows.push({ name: cleanName, price, category_name: category });
    if (rows.length >= MAX_ITEMS) break;
  }
  return rows;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  }
  if (!(await getStaffUser("menu.manage"))) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  let form: FormData;
  try { form = await request.formData(); } catch {
    return NextResponse.json({ error: "تعذّرت قراءة الملف." }, { status: 400 });
  }
  const file = form.get("file");
  const sourceUrl = form.get("url");
  let bytes: Buffer;
  if (typeof sourceUrl === "string" && sourceUrl) {
    let parsedUrl: URL;
    try { parsedUrl = new URL(sourceUrl); } catch {
      return NextResponse.json({ error: "رابط المنيو غير صالح." }, { status: 400 });
    }
    if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "www.bella-roses.com" ||
        parsedUrl.pathname !== "/assets/menu/bella-roses-menu.pdf" ||
        parsedUrl.username || parsedUrl.password) {
      return NextResponse.json({ error: "يسمح فقط برابط ملف المنيو الرسمي." }, { status: 400 });
    }
    try {
      const upstream = await fetch(parsedUrl.toString(), {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { Accept: "application/pdf" },
      });
      if (!upstream.ok) throw new Error("upstream");
      const contentType = upstream.headers.get("content-type") ?? "";
      const declaredLength = Number(upstream.headers.get("content-length") ?? 0);
      if ((contentType && !contentType.toLowerCase().includes("pdf")) ||
          (declaredLength && declaredLength > MAX_PDF_SIZE)) throw new Error("invalid");
      const arrayBuffer = await upstream.arrayBuffer();
      if (!arrayBuffer.byteLength || arrayBuffer.byteLength > MAX_PDF_SIZE) throw new Error("size");
      bytes = Buffer.from(arrayBuffer);
    } catch {
      return NextResponse.json({ error: "تعذّر تحميل ملف المنيو من الموقع الرسمي. تأكد أن الرابط متاح وحاول مرة أخرى." }, { status: 502 });
    }
  } else if (file instanceof File && file.type === "application/pdf" && file.size > 0 && file.size <= MAX_PDF_SIZE) {
    bytes = Buffer.from(await file.arrayBuffer());
  } else {
    return NextResponse.json({ error: "اختر ملف PDF صالحًا لا يتجاوز 10 ميجابايت." }, { status: 400 });
  }

  try {
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return NextResponse.json({ error: "محتوى الملف ليس PDF صالحًا." }, { status: 415 });
    }
    const parsed = await pdfParse(bytes);
    const items = parseMenuLines(parsed.text ?? "");
    if (!items.length) {
      return NextResponse.json({
        error: "لم نعثر على أصناف وأسعار قابلة للاستخراج. تأكد أن ملف PDF يحتوي نصًا قابلًا للتحديد وليس صورًا ممسوحة ضوئيًا.",
      }, { status: 422 });
    }
    return NextResponse.json({ items, pages: parsed.numpages, extracted: items.length });
  } catch (error) {
    console.error("PDF menu extraction failed", error);
    return NextResponse.json({ error: "تعذّر قراءة ملف PDF. جرّب تصديره مرة أخرى بصيغة PDF." }, { status: 422 });
  }
}

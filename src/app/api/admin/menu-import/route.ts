import { NextResponse } from "next/server";
import { getStaffUser } from "@/lib/staff-permissions";
import pdfParse from "pdf-parse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PDF_SIZE = 10 * 1024 * 1024;
const MAX_ITEMS = 500;

type MenuRow = { name: string; price: number; category_name: string };

function normalizeDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
}

/** Rebuild each PDF page from positioned text fragments instead of relying on
 * pdf-parse's default text concatenation, which often merges columns/labels. */
async function renderPage(page: {
  getTextContent: (options: { normalizeWhitespace: boolean; disableCombineTextItems: boolean }) => Promise<{
    items: Array<{ str?: string; transform?: number[]; width?: number }>;
  }>;
}) {
  const content = await page.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false });
  const fragments = content.items
    .filter(item => typeof item.str === "string" && item.str.trim())
    .map(item => ({
      text: item.str!.replace(/\s+/g, " ").trim(),
      x: item.transform?.[4] ?? 0,
      y: item.transform?.[5] ?? 0,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: Array<{ y: number; parts: typeof fragments }> = [];
  for (const fragment of fragments) {
    let line = lines.find(candidate => Math.abs(candidate.y - fragment.y) <= 2.5);
    if (!line) {
      line = { y: fragment.y, parts: [] };
      lines.push(line);
    }
    line.parts.push(fragment);
  }

  return lines
    .sort((a, b) => b.y - a.y)
    .map(line => line.parts.sort((a, b) => a.x - b.x).map(part => part.text).join(" ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function cleanName(value: string) {
  return value.replace(/[|•·]+/g, " ").replace(/[|•·–—-]+$/g, "")
    .replace(/\s+/g, " ").replace(/^[\s:：.،,]+|[\s:：.،,]+$/g, "")
    .replace(/^(?:السعر|price|ريال سعودي|ر\.س)\s*[:：-]?\s*/i, "").trim();
}

function normalizeNameForMatch(value: string) {
  return cleanName(value).normalize("NFKC").toLocaleLowerCase()
    .replace(/[\u064B-\u065F\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function editDistance(left: string, right: string) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
}

function isLikelyCategory(line: string) {
  if (line.length > 55 || /\d/.test(line)) return false;
  return /^(المقبلات|السلطات|الأطباق|اطباق|الأطباق الرئيسية|الوجبات|السندوتشات|السندويتشات|البرجر|بيتزا|الباستا|المكرونة|الحلويات|المشروبات|العصائر|القهوة|الشاي|الإضافات|الفطور|الفطار|kids|drinks|desserts|coffee|tea|salads|appetizers|main courses|burgers|pizza|pasta)\b/i.test(line);
}

function parseMenuLines(text: string): MenuRow[] {
  const rows: MenuRow[] = [];
  let category = "";
  let pendingName = "";
  const lines = text.replace(/\r/g, "\n").split("\n")
    .map(line => normalizeDigits(line).replace(/[،]/g, ",").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const pricePattern = /(?:^|\s)(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:ر\.?\s?س\.?|SAR|SR|ريال(?:\s?سعودي)?|جنيه|EGP|AED|د\.?\s?إ)?\s*$/i;
  const leadingPricePattern = /^\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:ر\.?\s?س\.?|SAR|SR|ريال(?:\s?سعودي)?|جنيه|EGP|AED|د\.?\s?إ)?\s*[-|•·:]?\s*(.+)$/i;

  const addRow = (nameValue: string, priceValue: string) => {
    const name = cleanName(nameValue);
    const price = Number(priceValue.replace(",", "."));
    if (!name || name.length > 160 || !Number.isFinite(price) || price <= 0 || price > 1000000) return;
    if (/^(page|صفحة)\s*\d+/i.test(name)) return;
    rows.push({ name, price, category_name: category });
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\u00a0/g, " ").trim();
    if (/^(page|صفحة)\s*\d+$/i.test(line)) continue;

    const leading = line.match(leadingPricePattern);
    if (leading && leading[2].trim().length >= 2) {
      addRow(leading[2], leading[1]);
      pendingName = "";
      if (rows.length >= MAX_ITEMS) break;
      continue;
    }

    const trailing = line.match(pricePattern);
    if (trailing) {
      // Use the actual matched numeric token boundary; avoid losing names containing digits.
      const token = trailing[1];
      const tokenIndex = line.lastIndexOf(token);
      const inlineName = cleanName(line.slice(0, tokenIndex));
      if (inlineName) {
        addRow(inlineName, token);
        pendingName = "";
      } else if (pendingName) {
        addRow(pendingName, token);
        pendingName = "";
      }
      if (rows.length >= MAX_ITEMS) break;
      continue;
    }

    if (isLikelyCategory(line)) {
      category = cleanName(line);
      pendingName = "";
      continue;
    }

    // Some PDFs place the product title and its price on separate text rows.
    if (line.length >= 2 && line.length <= 160 && !/^\d+(?:[.,]\d+)?$/.test(line) &&
        !/^(www\.|https?:|tel:|\+?\d[\d\s()-]{6,})/i.test(line)) {
      pendingName = cleanName(line);
    }
  }

  // Keep the first occurrence when the PDF repeats the same item across
  // overlapping text fragments, while preserving distinct prices as variants.
  const accepted: MenuRow[] = [];
  for (const row of rows) {
    const normalized = normalizeNameForMatch(row.name);
    if (!normalized || normalized.length < 2) continue;
    const duplicate = accepted.some(existing => {
      if (existing.price !== row.price || normalizeNameForMatch(existing.category_name) !== normalizeNameForMatch(row.category_name)) return false;
      const other = normalizeNameForMatch(existing.name);
      if (normalized === other) return true;
      if (Math.min(normalized.length, other.length) < 8 || Math.abs(normalized.length - other.length) > 2) return false;
      return editDistance(normalized, other) / Math.max(normalized.length, other.length) <= 0.10;
    });
    if (!duplicate) accepted.push(row);
    if (accepted.length >= MAX_ITEMS) break;
  }
  return accepted;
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
  const ocrText = form.get("ocrText");
  if (typeof ocrText === "string" && ocrText.length > 0) {
    if (ocrText.length > 1_500_000) {
      return NextResponse.json({ error: "نص OCR أكبر من الحد المسموح." }, { status: 413 });
    }
    const items = parseMenuLines(ocrText);
    return NextResponse.json({ items, pages: Number(form.get("pages") ?? 0), extracted: items.length, source: "ocr" });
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

  if (new URL(request.url).searchParams.get("raw") === "1") {
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" } });
  }

  try {
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return NextResponse.json({ error: "محتوى الملف ليس PDF صالحًا." }, { status: 415 });
    }
    const parsePdfWithOptions = pdfParse as unknown as (data: Buffer, options: { pagerender: typeof renderPage }) => Promise<{ text: string; numpages: number }>;
    const parsed = await parsePdfWithOptions(bytes, { pagerender: renderPage });
    const items = parseMenuLines(parsed.text ?? "");
    if (!items.length) {
      return NextResponse.json({
        error: "لم نعثر على أصناف وأسعار قابلة للاستخراج. قد يكون الملف ممسوحًا ضوئيًا كصور ويحتاج إلى OCR، أو أن تنسيق المنيو يحتاج إلى ضبط خاص.",
        pages: parsed.numpages,
      }, { status: 422 });
    }
    return NextResponse.json({ items, pages: parsed.numpages, extracted: items.length });
  } catch (error) {
    console.error("PDF menu extraction failed", error);
    return NextResponse.json({ error: "تعذّر قراءة ملف PDF. جرّب تصديره مرة أخرى بصيغة PDF." }, { status: 422 });
  }
}

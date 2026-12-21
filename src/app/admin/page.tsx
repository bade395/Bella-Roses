"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

type AdminUser = { id: string; email: string; name: string; permissions: string[]; readOnly: boolean; role: string };
type Category = {
  $id: string; name_ar: string; name_en: string; description_ar?: string;
  description_en?: string; image_id?: string; is_active?: boolean; sort_order?: number;
};
type Product = {
  $id: string; category_id: string; name_ar: string; name_en: string;
  description_ar?: string; description_en?: string; price: number; image_id?: string;
  is_available?: boolean; is_featured?: boolean; sort_order?: number;
};
type PdfMenuItem = {
  name: string; price: number; category_name: string; category_id: string;
  selected: boolean; duplicate: boolean; reviewRequired?: boolean; reviewReason?: string;
  description?: string; image_data?: string;
};
type CategoryForm = {
  name_ar: string; name_en: string; description_ar: string; description_en: string;
  is_active: boolean; sort_order: number;
};
type ProductForm = {
  category_id: string; name_ar: string; name_en: string; description_ar: string;
  description_en: string; price: string; image_id: string; is_available: boolean;
  is_featured: boolean; sort_order: number;
};

const emptyCategory: CategoryForm = {
  name_ar: "", name_en: "", description_ar: "", description_en: "", is_active: true, sort_order: 0,
};
const emptyProduct: ProductForm = {
  category_id: "", name_ar: "", name_en: "", description_ar: "", description_en: "",
  price: "", image_id: "", is_available: true, is_featured: false, sort_order: 0,
};


function downloadMenuExcelTemplate() {
  const encoder = new TextEncoder();
  const files: Array<[string, string]> = [
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="المنتجات" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="3" width="26" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>اسم المنتج</t></is></c><c r="B1" t="inlineStr"><is><t>السعر</t></is></c><c r="C1" t="inlineStr"><is><t>التصنيف</t></is></c></row>' + Array.from({length:100}, (_,i) => '<row r="' + (i+2) + '"></row>').join("") + '</sheetData><autoFilter ref="A1:C101"/></worksheet>']
  ];
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  const crc32 = (data: Uint8Array) => { let crc = 0xFFFFFFFF; for (const byte of data) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; };
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const put16 = (view: DataView, at: number, value: number) => view.setUint16(at, value, true);
  const put32 = (view: DataView, at: number, value: number) => view.setUint32(at, value, true);
  for (const [name, content] of files) {
    const nameBytes = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
    const header = new Uint8Array(30 + nameBytes.length), hv = new DataView(header.buffer);
    put32(hv,0,0x04034b50); put16(hv,4,20); put16(hv,6,0x0800); put16(hv,8,0);
    put32(hv,14,crc); put32(hv,18,data.length); put32(hv,22,data.length); put16(hv,26,nameBytes.length);
    header.set(nameBytes,30); local.push(header,data);
    const directory = new Uint8Array(46 + nameBytes.length), dv = new DataView(directory.buffer);
    put32(dv,0,0x02014b50); put16(dv,4,20); put16(dv,6,20); put16(dv,8,0x0800); put16(dv,10,0);
    put32(dv,16,crc); put32(dv,20,data.length); put32(dv,24,data.length); put16(dv,28,nameBytes.length); put32(dv,42,offset);
    directory.set(nameBytes,46); central.push(directory); offset += header.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  put32(ev,0,0x06054b50); put16(ev,8,files.length); put16(ev,10,files.length); put32(ev,12,centralSize); put32(ev,16,offset);
  const blobParts = [...local, ...central, end].map(part => part.slice().buffer as ArrayBuffer);
  const blob = new Blob(blobParts, {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const url = URL.createObjectURL(blob), link = window.document.createElement("a");
  link.href = url; link.download = "Bella-Roses-Menu-Import-Template.xlsx"; link.click();
  URL.revokeObjectURL(url);
}

export default function AdminHomePage() {
  const router = useRouter();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [shareUrl, setShareUrl] = useState("");
  const [shareEnabled, setShareEnabled] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const [tab, setTab] = useState<"products" | "categories">("products");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(emptyCategory);
  const [productForm, setProductForm] = useState<ProductForm>(emptyProduct);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const cropDrag = useRef<{ pointerId: number; startX: number; startY: number; cropX: number; cropY: number } | null>(null);
  const [search, setSearch] = useState("");
  const [pdfItems, setPdfItems] = useState<PdfMenuItem[]>([]);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfProgress, setPdfProgress] = useState("");
  const [importSection, setImportSection] = useState<"lounge" | "restaurant">("restaurant");
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!imageFile) { setImagePreviewUrl(""); return; }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [categoryResponse, productResponse] = await Promise.all([
        fetch("/api/admin/menu?kind=categories", { cache: "no-store" }),
        fetch("/api/admin/menu?kind=products", { cache: "no-store" }),
      ]);
      if (categoryResponse.status === 401 || productResponse.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (!categoryResponse.ok || !productResponse.ok) {
        const failed = !categoryResponse.ok ? categoryResponse : productResponse;
        const data = await failed.json().catch(() => ({}));
        throw new Error(data.error ?? "تعذّر تحميل بيانات القائمة.");
      }
      const [categoryData, productData] = await Promise.all([categoryResponse.json(), productResponse.json()]);
      setCategories(categoryData.rows ?? []);
      setProducts(productData.rows ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/me", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Unauthorized");
        return response.json() as Promise<{ user: Omit<AdminUser, "permissions" | "readOnly" | "role">; staff: { permissions: string[]; readOnly?: boolean; role: string } }>;
      })
      .then(result => { if (!active) return; const permissions = result.staff?.permissions ?? []; if (!permissions.includes("menu.manage")) { router.replace("/admin/orders"); return; } setUser({ ...result.user, permissions, readOnly: result.staff?.readOnly === true, role: result.staff?.role ?? "owner" });
        if (result.staff?.role === "owner" && !result.staff?.readOnly) { void fetch("/api/admin/share", { cache: "no-store" }).then(response => response.json()).then(data => { if (active) setShareEnabled(data.enabled === true); }).catch(() => undefined); } })
      .catch(() => { router.replace("/admin/login"); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (user) void loadData();
  }, [user, loadData]);

  async function createShareLink() {
    setShareBusy(true); setShareMessage(""); setShareUrl("");
    try {
      const response = await fetch("/api/admin/share", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر إنشاء رابط المشاهدة.");
      setShareUrl(data.url);
      setShareEnabled(true);
      setShareMessage("تم تفعيل رابط المشاهدة. انسخه واحتفظ به؛ لن يظهر مرة أخرى بعد مغادرة هذه الصفحة.");
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : "تعذّر إنشاء الرابط.");
    } finally { setShareBusy(false); }
  }

  async function disableShareLink() {
    setShareBusy(true); setShareMessage("");
    try {
      const response = await fetch("/api/admin/share", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذّر إيقاف المشاركة.");
      setShareUrl("");
      setShareEnabled(false);
      setShareMessage("تم إيقاف الرابط وإبطال الجلسات الحالية.");
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : "تعذّر إيقاف المشاركة.");
    } finally { setShareBusy(false); }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/admin/login");
    router.refresh();
  }

  function startNew() {
    setEditingId(null);
    setError("");
    setNotice("");
    setImageFile(null);
    setCategoryForm(emptyCategory);
    setProductForm({ ...emptyProduct, category_id: categories.find(item => item.is_active !== false)?.$id ?? "" });
    setShowForm(true);
  }

  function editCategory(item: Category) {
    setEditingId(item.$id);
    setCategoryForm({
      name_ar: item.name_ar, name_en: item.name_en, description_ar: item.description_ar ?? "",
      description_en: item.description_en ?? "", is_active: item.is_active !== false,
      sort_order: item.sort_order ?? 0,
    });
    setShowForm(true); setError(""); setNotice("");
  }

  function editProduct(item: Product) {
    setEditingId(item.$id);
    setProductForm({
      category_id: item.category_id, name_ar: item.name_ar, name_en: item.name_en,
      description_ar: item.description_ar ?? "", description_en: item.description_en ?? "",
      price: String(item.price), image_id: item.image_id ?? "", is_available: item.is_available !== false,
      is_featured: item.is_featured === true, sort_order: item.sort_order ?? 0,
    });
    setImageFile(null); setCropX(50); setCropY(50); setShowForm(true); setError(""); setNotice("");
  }

  function startCropDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!imagePreviewUrl || event.button !== 0) return;
    cropDrag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, cropX, cropY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveCropDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = cropDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setCropX(Math.max(0, Math.min(100, drag.cropX - ((event.clientX - drag.startX) / bounds.width) * 100)));
    setCropY(Math.max(0, Math.min(100, drag.cropY - ((event.clientY - drag.startY) / bounds.height) * 100)));
  }

  function endCropDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (cropDrag.current?.pointerId === event.pointerId) cropDrag.current = null;
  }

  async function uploadImage() {
    if (!imageFile) return productForm.image_id;

    // Normalize every menu photo to 1200x900 (4:3), cropping without stretching.
    const source = await createImageBitmap(imageFile);
    const targetRatio = 4 / 3;
    let sourceWidth = source.width;
    let sourceHeight = source.height;
    if (sourceWidth / sourceHeight > targetRatio) {
      sourceWidth = sourceHeight * targetRatio;
    } else {
      sourceHeight = sourceWidth / targetRatio;
    }
    const sourceX = (source.width - sourceWidth) * (cropX / 100);
    const sourceY = (source.height - sourceHeight) * (cropY / 100);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("تعذّر تجهيز الصورة. جرّب ملفًا آخر.");
    context.drawImage(source, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, 1200, 900);
    source.close();
    const processedBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("تعذّر معالجة الصورة.")), "image/webp", 0.9);
    });
    const processedFile = new File([processedBlob], "bella-menu-image.webp", { type: "image/webp" });
    const form = new FormData();
    form.set("file", processedFile);
    const response = await fetch("/api/admin/menu-image", { method: "POST", body: form });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "تعذّر رفع الصورة.");
    return result.fileId as string;
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      const kind = tab;
      let payload: Record<string, unknown>;
      if (kind === "categories") {
        payload = { kind, ...categoryForm };
      } else {
        if (!productForm.category_id) throw new Error("أضف تصنيفًا أولًا قبل إضافة المنتجات.");
        const imageId = await uploadImage();
        payload = { kind, ...productForm, price: Number(productForm.price), image_id: imageId };
      }
      const response = await fetch("/api/admin/menu", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId ? { ...payload, id: editingId } : payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "تعذّر حفظ البيانات.");
      setShowForm(false); setEditingId(null); setImageFile(null);
      setNotice(editingId ? "تم حفظ التعديلات بنجاح." : "تمت الإضافة بنجاح.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر حفظ البيانات.");
    } finally {
      setSaving(false);
    }
  }

  async function runPdfOcr(file?: File) {
    setPdfProgress("جارٍ تجهيز محرك OCR العربي والإنجليزي...");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
    let pdfBytes: ArrayBuffer;
    if (file) {
      pdfBytes = await file.arrayBuffer();
    } else {
      const form = new FormData();
      form.set("url", "https://www.bella-roses.com/assets/menu/bella-roses-menu.pdf?v=20261129-1");
      const response = await fetch("/api/admin/menu-import?raw=1", { method: "POST", body: form });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "تعذّر تجهيز ملف PDF لتشغيل OCR.");
      }
      pdfBytes = await response.arrayBuffer();
    }

    const document = await pdfjs.getDocument({ data: new Uint8Array(pdfBytes), isEvalSupported: false }).promise;
    if (document.numPages > 60) throw new Error("الملف يحتوي على أكثر من 60 صفحة. قسّمه إلى ملفات أصغر لتجنب انتهاء وقت المعالجة.");
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("ara+eng", 1, {
      logger: event => {
        if (event.status === "recognizing text") {
          setPdfProgress(`OCR: صفحة قيد المعالجة — ${Math.round((event.progress ?? 0) * 100)}٪`);
        }
      },
    });
    const pages: string[] = [];
    const pageConfidences: number[] = [];
    const failedPages: number[] = [];
    try {
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        let canvas: HTMLCanvasElement | null = null;
        let page: Awaited<ReturnType<typeof document.getPage>> | null = null;
        try {
          setPdfProgress(`OCR عربي وإنجليزي: معالجة الصفحة ${pageNumber} من ${document.numPages}...`);
          page = await document.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 2.6 });
          canvas = window.document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) throw new Error("تعذّر تجهيز صورة الصفحة لتشغيل OCR.");
          await page.render({ canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          const recognized = (result.data.text ?? "").trim();
          if (recognized) {
            pages.push(`\n\n--- PAGE ${pageNumber} ---\n${recognized}`);
            pageConfidences.push(Number(result.data.confidence ?? 0));
          } else failedPages.push(pageNumber);
        } catch (pageError) {
          console.error(`PDF OCR page ${pageNumber} failed`, pageError);
          failedPages.push(pageNumber);
        } finally {
          if (canvas) { canvas.width = 0; canvas.height = 0; }
          page?.cleanup();
        }
      }
    } finally {
      await worker.terminate();
      await document.destroy();
    }
    if (!pages.length) throw new Error("تعذّر قراءة أي صفحة من ملف المنيو باستخدام OCR.");

    setPdfProgress("جارٍ تنظيم نتائج OCR وربط الأسماء بالأسعار...");
    const form = new FormData();
    form.set("ocrText", pages.join("\n"));
    form.set("pages", String(document.numPages));
    const response = await fetch("/api/admin/menu-import", { method: "POST", body: form });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "تعذّر تحليل النص المستخرج بتقنية OCR.");
    const confidence = pageConfidences.length ? Math.round(pageConfidences.reduce((sum, value) => sum + value, 0) / pageConfidences.length) : 0;
    return { items: result.items as Array<{ name: string; price: number; category_name: string }>, pages: Number(document.numPages), confidence, failedPages };
  }

  async function parseStructuredMenuFile(file: File): Promise<Array<{ name: string; price: number; category_name: string }>> {
    const normalizeHeader = (value: string) => value.normalize("NFKC").toLocaleLowerCase()
      .replace(/[\u064B-\u065F\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
    const findColumns = (headers: string[]) => {
      const normalized = headers.map(normalizeHeader);
      const find = (aliases: string[]) => normalized.findIndex(header => aliases.some(alias => header === normalizeHeader(alias) || header.includes(normalizeHeader(alias))));
      const name = find(["اسم المنتج", "اسم الصنف", "اسم الوجبة", "المنتج", "الصنف", "product name", "item name", "product", "item", "name"]);
      const price = find(["السعر", "سعر", "price", "cost"]);
      const category = find(["التصنيف", "القسم", "الفئة", "نوع المنتج", "category", "section", "group"]);
      if (name < 0 || price < 0 || category < 0) throw new Error("لم أتعرف على أعمدة الملف. يجب أن يحتوي الصف الأول على: اسم المنتج، السعر، التصنيف.");
      return { name, price, category };
    };
    const normalizePrice = (value: string) => {
      const digits = value.replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
        .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
        .replace(/[٬،]/g, "").replace(/٫/g, ".").replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}(?:\D|$))/g, "");
      return Number(digits.replace(",", "."));
    };
    const toItems = (rows: string[][]) => {
      const headerIndex = rows.findIndex(row => {
        const normalized = row.map(normalizeHeader);
        return normalized.some(value => ["اسم المنتج", "اسم الصنف", "product name", "item name", "name"].some(alias => value === normalizeHeader(alias))) &&
          normalized.some(value => ["السعر", "price"].some(alias => value === normalizeHeader(alias))) &&
          normalized.some(value => ["التصنيف", "القسم", "category", "section"].some(alias => value === normalizeHeader(alias)));
      });
      if (headerIndex < 0) throw new Error("لم أجد صف العناوين الثلاثة (اسم المنتج، السعر، التصنيف) في الملف.");
      const columns = findColumns(rows[headerIndex]);
      const items = rows.slice(headerIndex + 1).map(row => {
        const name = (row[columns.name] ?? "").trim();
        const priceText = (row[columns.price] ?? "").trim();
        const category_name = (row[columns.category] ?? "").trim();
        const price = normalizePrice(priceText);
        if (!name && !priceText && !category_name) return null;
        if (!name || !priceText || !category_name || !Number.isFinite(price) || price <= 0) return null;
        return { name, price, category_name };
      }).filter((item): item is { name: string; price: number; category_name: string } => Boolean(item));
      if (!items.length) throw new Error("تم العثور على الجدول لكن لم أجد صفوفًا مكتملة بأسماء وأسعار وتصنيفات صحيحة.");
      if (items.length > 500) throw new Error("الملف يحتوي على أكثر من 500 منتج. قسّمه إلى ملفات أصغر.");
      return items;
    };
    const parseDelimited = (text: string) => {
      const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
      const first = lines.find(line => !/^\s*\|?\s*:?-{3,}/.test(line)) ?? "";
      const delimiter = first.includes("|") ? "|" : first.includes("\t") ? "\t" :
        (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
      const rows: string[][] = [];
      for (const line of lines) {
        if (/^\s*\|?\s*:?-{3,}/.test(line)) continue;
        const cells: string[] = [];
        let value = "", quoted = false;
        for (let index = 0; index < line.length; index += 1) {
          const char = line[index];
          if (char === '"' && line[index + 1] === '"' && quoted) { value += '"'; index += 1; }
          else if (char === '"') quoted = !quoted;
          else if (char === delimiter && !quoted) { cells.push(value.trim()); value = ""; }
          else value += char;
        }
        cells.push(value.trim());
        if (delimiter === "|" && cells[0] === "") cells.shift();
        if (delimiter === "|" && cells[cells.length - 1] === "") cells.pop();
        rows.push(cells);
      }
      return rows;
    };
    if (/\.xlsx$/i.test(file.name)) {
      const buffer = await file.arrayBuffer();
      const view = new DataView(buffer);
      const bytes = new Uint8Array(buffer);
      let endRecord = -1;
      for (let offset = Math.max(0, bytes.length - 65557); offset <= bytes.length - 22; offset += 1) {
        if (view.getUint32(offset, true) === 0x06054b50) endRecord = offset;
      }
      if (endRecord < 0) throw new Error("ملف Excel غير صالح أو تالف.");
      const entries = new Map<string, { method: number; size: number; offset: number }>();
      const count = view.getUint16(endRecord + 10, true);
      let cursor = view.getUint32(endRecord + 16, true);
      for (let index = 0; index < count; index += 1) {
        if (view.getUint32(cursor, true) !== 0x02014b50) break;
        const method = view.getUint16(cursor + 10, true);
        const size = view.getUint32(cursor + 20, true);
        const nameLength = view.getUint16(cursor + 28, true);
        const extraLength = view.getUint16(cursor + 30, true);
        const commentLength = view.getUint16(cursor + 32, true);
        const localOffset = view.getUint32(cursor + 42, true);
        const name = new TextDecoder().decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
        entries.set(name, { method, size, offset: localOffset });
        cursor += 46 + nameLength + extraLength + commentLength;
      }
      const readEntry = async (path: string) => {
        const entry = entries.get(path);
        if (!entry) return "";
        const offset = entry.offset;
        const nameLength = view.getUint16(offset + 26, true);
        const extraLength = view.getUint16(offset + 28, true);
        const dataStart = offset + 30 + nameLength + extraLength;
        const compressed = bytes.slice(dataStart, dataStart + entry.size);
        if (entry.method === 0) return new TextDecoder().decode(compressed);
        if (entry.method !== 8) throw new Error("صيغة ضغط ملف Excel غير مدعومة.");
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return await new Response(stream).text();
      };
      const sharedXml = await readEntry("xl/sharedStrings.xml");
      const shared = sharedXml ? Array.from(new DOMParser().parseFromString(sharedXml, "application/xml").getElementsByTagNameNS("*", "si"))
        .map(si => Array.from(si.getElementsByTagNameNS("*", "t")).map(node => node.textContent ?? "").join("")) : [];
      const sheetPath = [...entries.keys()].filter(path => /^xl\/worksheets\/sheet\d+\.xml$/.test(path)).sort()[0];
      if (!sheetPath) throw new Error("ملف Excel لا يحتوي على ورقة بيانات قابلة للقراءة.");
      const sheetXml = await readEntry(sheetPath);
      const document = new DOMParser().parseFromString(sheetXml, "application/xml");
      const rows = Array.from(document.getElementsByTagNameNS("*", "row")).map(row => {
        const values: string[] = [];
        Array.from(row.getElementsByTagNameNS("*", "c")).forEach(cell => {
          const reference = cell.getAttribute("r") ?? "A1";
          const letters = reference.replace(/[0-9]/g, "");
          const columnIndex = Array.from(letters).reduce((total, letter) => total * 26 + letter.toUpperCase().charCodeAt(0) - 64, 0) - 1;
          const type = cell.getAttribute("t");
          const value = cell.getElementsByTagNameNS("*", "v")[0]?.textContent ?? "";
          if (type === "s") values[columnIndex] = shared[Number(value)] ?? "";
          else if (type === "inlineStr") values[columnIndex] = Array.from(cell.getElementsByTagNameNS("*", "t")).map(node => node.textContent ?? "").join("");
          else values[columnIndex] = value;
        });
        return values;
      });
      return toItems(rows);
    }
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw new Error("ارفع ملف PDF أو Excel بصيغة XLSX أو CSV أو TSV.");
    return toItems(parseDelimited(await file.text()));
  }

  async function extractPdf(file?: File) {
    setPdfBusy(true); setPdfProgress("جارٍ فحص ملف المنيو..."); setError(""); setNotice(""); setPdfItems([]);
    try {
      let parsed: Array<{ name: string; price: number; category_name: string }>;
      let confidence = 100;
      let pages = 1;
      let failedPages: number[] = [];
      if (file && !/\.pdf$/i.test(file.name)) {
        setPdfProgress("جارٍ قراءة أعمدة اسم المنتج والسعر والتصنيف...");
        parsed = await parseStructuredMenuFile(file);
      } else {
        const form = new FormData();
        if (file) form.set("file", file);
        else form.set("url", "https://www.bella-roses.com/assets/menu/bella-roses-menu.pdf?v=20261129-1");
        const response = await fetch("/api/admin/menu-import", { method: "POST", body: form });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "تعذّر استخراج الأصناف من الملف.");
        const ocr = await runPdfOcr(file);
        const combined = [
          ...((result.items ?? []) as Array<{ name: string; price: number; category_name: string }>),
          ...ocr.items,
        ];
        const seen = new Set<string>();
        parsed = combined.filter(item => {
          const key = item.name.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase() + "|" + item.price;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        confidence = ocr.confidence;
        pages = ocr.pages;
        failedPages = ocr.failedPages;
      }
      const normalizeName = (value: string) => value.normalize("NFKC").toLocaleLowerCase()
        .replace(/[\u064B-\u065F\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
        .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
      const similarName = (left: string, right: string) => {
        const x = normalizeName(left), y = normalizeName(right);
        if (!x || !y) return false;
        if (x === y) return true;
        if (Math.abs(x.length - y.length) > 2 || Math.min(x.length, y.length) < 7) return false;
        let previous = Array.from({ length: y.length + 1 }, (_, i) => i);
        for (let i = 1; i <= x.length; i += 1) {
          const current = [i];
          for (let j = 1; j <= y.length; j += 1) current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
          previous = current;
        }
        return previous[y.length] / Math.max(x.length, y.length) <= 0.12;
      };
      const normalizeCategoryText = (value: string) => normalizeName(value);
      const categoryAliases: Array<{ keys: string[]; terms: string[] }> = [
        { keys: ["مشروبات", "drinks", "beverages"], terms: ["مشروب", "عصير", "ماء", "مياه", "قهوة", "كابتشينو", "لاتيه", "شاي", "موهيتو", "كوكتيل", "ميلك شيك", "soda", "juice", "water", "coffee", "tea", "mojito", "milkshake"] },
        { keys: ["حلويات", "desserts", "sweets"], terms: ["كيك", "تشيز", "وافل", "بان كيك", "كريب حلو", "ايس كريم", "آيس كريم", "براونيز", "حلى", "حلا", "cake", "cheese cake", "waffle", "pancake", "ice cream", "brownie"] },
        { keys: ["سلطات", "salads"], terms: ["سلطة", "سيزر", "فتوش", "تبولة", "salad", "caesar", "fattoush", "tabbouleh"] },
        { keys: ["مقبلات", "appetizers", "starters"], terms: ["مقبلات", "بطاطس", "بطاطا", "ناجت", "حلقات بصل", "موزاريلا", "سمبوسة", "حمص", "متبل", "appetizer", "fries", "nuggets", "onion rings", "mozzarella", "hummus"] },
        { keys: ["بيتزا", "pizza"], terms: ["بيتزا", "pizza"] },
        { keys: ["برجر", "burger", "burgers"], terms: ["برجر", "برغر", "burger"] },
        { keys: ["باستا", "pasta", "مكرونة"], terms: ["باستا", "مكرونة", "سباغيتي", "لازانيا", "pasta", "spaghetti", "lasagna"] },
        { keys: ["ساندوتش", "سندوتش", "sandwich"], terms: ["ساندوتش", "سندوتش", "راب", "كلوب", "توست", "sandwich", "wrap", "club", "toast"] },
        { keys: ["فطور", "فطار", "breakfast"], terms: ["فطور", "فطار", "بيض", "اومليت", "بان كيك", "breakfast", "egg", "omelette"] },
        { keys: ["اطباق رئيسية", "الأطباق الرئيسية", "main courses", "main dishes"], terms: ["ستيك", "دجاج", "فراخ", "لحم", "مشوي", "كباب", "شيش", "سمك", "رز", "steak", "chicken", "beef", "grilled", "kebab", "fish", "rice"] },
      ];
      const inferCategory = (item: { name: string; category_name: string }) => {
        const source = normalizeCategoryText(`${item.category_name} ${item.name}`);
        const scored = categories.filter(category => category.is_active !== false).map(category => {
          const names = [category.name_ar, category.name_en].map(normalizeCategoryText).filter(Boolean);
          let score = names.reduce((best, name) => source.includes(name) || name.includes(source) ? Math.max(best, 100) : best, 0);
          for (const group of categoryAliases) {
            const categoryKeyMatch = group.keys.some(key => names.some(name => name.includes(normalizeCategoryText(key)) || normalizeCategoryText(key).includes(name)));
            if (categoryKeyMatch) {
              for (const term of group.terms) if (normalizeCategoryText(item.name).includes(normalizeCategoryText(term))) score = Math.max(score, 80);
              if (group.keys.some(key => normalizeCategoryText(item.category_name).includes(normalizeCategoryText(key)))) score = Math.max(score, 100);
            }
          }
          return { category, score };
        }).sort((left, right) => right.score - left.score);
        return scored[0]?.score >= 80 && scored[0].score > (scored[1]?.score ?? 0) ? scored[0].category : undefined;
      };
      const mapped = parsed.map(item => {
        const categoryMatch = inferCategory(item);
        const duplicate = products.some(product => similarName(product.name_ar, item.name) || similarName(product.name_en, item.name));
        const suspiciousPrice = !Number.isFinite(item.price) || item.price < 1 || item.price > 1000;
        const reviewReason = confidence < 75 ? "ثقة OCR منخفضة — راجع الاسم والسعر" :
          suspiciousPrice ? "السعر خارج النطاق المعتاد — راجعه قبل الاستيراد" :
          !categoryMatch ? "تعذّر تحديد التصنيف بثقة" : "";
        const reviewRequired = Boolean(reviewReason);
        return { ...item, category_id: categoryMatch?.$id ?? "", category_name: categoryMatch?.name_ar ?? item.category_name,
          selected: !duplicate && !reviewRequired, duplicate, reviewRequired, reviewReason };
      });
      setPdfItems(mapped);
      setPdfItems(mapped);
      const failedNotice = failedPages.length ? " تعذرت قراءة الصفحات: " + failedPages.join("، ") + "." : "";
      const sourceNotice = file && !/\.pdf$/i.test(file.name) ? "تمت قراءة صفوف الجدول مباشرةً دون OCR." : "متوسط ثقة OCR: " + confidence + "٪.";
      setNotice("اكتمل تحليل " + pages + " ملف/صفحة. " + sourceNotice + " تم استخراج " + mapped.length + " صفًا؛ راجع الجدول قبل الحفظ." + failedNotice);
      setPdfProgress("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّرت قراءة ملف المنيو.");
      setPdfProgress("");
    } finally {
      setPdfBusy(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  }

  async function extractHtmlMenu(file: File) {
    setPdfBusy(true); setPdfProgress("جارٍ تحليل ملف HTML واستخراج الأصناف والصور..."); setError(""); setNotice(""); setPdfItems([]);
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error("حجم ملف HTML أكبر من 30 ميجابايت.");
      const parsed = new DOMParser().parseFromString(await file.text(), "text/html");
      const cards = Array.from(parsed.querySelectorAll(".fDZMyq_cell"));
      if (!cards.length) throw new Error("لم نعثر على بطاقات أصناف في ملف HTML. تأكد أنه ملف محفوظ من صفحة المنيو.");
      const digits = (v: string) => v.replace(/[٠-٩۰-۹]/g, d => String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(d) % 10));
      const found: Array<{name:string;price:number;category_name:string;description:string;image_data:string}> = [];
      for (const card of cards) {
        const name = card.querySelector(".fDZMyq_title")?.textContent?.trim() ?? "";
        const priceText = Array.from(card.querySelectorAll("span")).map(n => n.textContent?.trim() ?? "").find(v => /^\d+(?:[.,]\d{1,2})?$/.test(digits(v)));
        const price = priceText ? Number(digits(priceText).replace(",", ".")) : NaN;
        if (!name || !Number.isFinite(price) || price < 0 || price > 1000000) continue;
        const img = card.querySelector("img")?.getAttribute("src") ?? "";
        const description = Array.from(card.querySelectorAll("p, .MuiTypography-body2")).map(n => n.textContent?.trim() ?? "").find(v => v && v !== name && v.length > 12 && !/^\d+(?:[.,]\d+)?$/.test(v)) ?? "";
        const category = card.closest(".jvr85G_wrapper")?.querySelector(".jvr85G_category")?.textContent?.trim() ?? "";
        found.push({name,price,category_name:category,description,image_data:img.startsWith("data:image/") ? img : ""});
      }
      const unique = found.filter((item,i,all) => all.findIndex(other => other.name.toLocaleLowerCase() === item.name.toLocaleLowerCase() && other.price === item.price) === i);
      if (!unique.length) throw new Error("لم نعثر على أصناف تحتوي على اسم وسعر صالحين.");
      const normalizeCategory = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
      const categoryMap = new Map(categories.flatMap(c => [[normalizeCategory(c.name_ar),c.$id] as const,[normalizeCategory(c.name_en),c.$id] as const]));
      const existing = new Set(products.map(p => p.name_ar.trim().toLocaleLowerCase()));
      setPdfItems(unique.map(item => {
        const duplicate = existing.has(item.name.trim().toLocaleLowerCase());
        const categoryName = item.category_name.trim() || "غير مصنف";
        return {name:item.name,price:item.price,category_name:categoryName,category_id:categoryMap.get(normalizeCategory(categoryName)) ?? "__new__",selected:!duplicate,duplicate,description:item.description,image_data:item.image_data};
      }));
      setTab("products"); setPdfProgress("");
      setNotice(`تم استخراج ${unique.length} صنفًا، منها ${unique.filter(x => x.image_data).length} صورة مضمّنة. راجع المعاينة قبل الحفظ.`);
    } catch (e) { setPdfProgress(""); setError(e instanceof Error ? e.message : "تعذّر تحليل HTML."); }
    finally { setPdfBusy(false); }
  }

  async function uploadImportedImage(dataUrl?: string) {
    if (!dataUrl?.startsWith("data:image/")) return "";
    const blob = await (await fetch(dataUrl)).blob();
    const bitmap = await createImageBitmap(blob), ratio = 4 / 3;
    const width = bitmap.width / bitmap.height > ratio ? bitmap.height * ratio : bitmap.width;
    const height = bitmap.width / bitmap.height > ratio ? bitmap.height : bitmap.width / ratio;
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 900;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); throw new Error("تعذّر تجهيز صورة المنتج."); }
    context.drawImage(bitmap,(bitmap.width-width)/2,(bitmap.height-height)/2,width,height,0,0,1200,900); bitmap.close();
    const image = await new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("تعذّر معالجة الصورة.")),"image/webp",0.88));
    const form = new FormData(); form.set("file",new File([image],"menu-import.webp",{type:"image/webp"}));
    const response = await fetch("/api/admin/menu-image",{method:"POST",body:form}), result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "فشل رفع صورة المنتج.");
    return result.fileId as string;
  }

  async function importPdfItems() {
    const selected = pdfItems.filter(item => item.selected);
    if (!selected.length) { setError("حدد صنفًا واحدًا على الأقل للاستيراد."); return; }
    if (selected.some(item => !item.name.trim() || !item.category_name.trim() || !Number.isFinite(item.price) || item.price < 0)) {
      setError("أكمل اسم وسعر وتصنيف كل صنف محدد قبل الاستيراد."); return;
    }
    setPdfBusy(true); setError(""); setNotice(""); setPdfProgress("جارٍ حفظ الأصناف...");
    let imported = 0;
    const failures: string[] = [];
    const resolvedCategories = new Map<string, string>();
    const normalizeImportedCategory = (value: string) => value.normalize("NFKC").toLocaleLowerCase()
      .replace(/[\u064B-\u065F\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
    for (const item of selected) {
      try {
        const categoryName = item.category_name.trim() || "غير مصنف";
        const categoryKey = normalizeImportedCategory(categoryName);
        let categoryId = item.category_id && item.category_id !== "__new__" ? item.category_id : resolvedCategories.get(categoryKey) ?? "";
        if (!categoryId) {
          const existing = categories.find(category => category.is_active !== false &&
            [category.name_ar, category.name_en].some(name => normalizeImportedCategory(name) === categoryKey));
          categoryId = existing?.$id ?? "";
        }
        if (!categoryId) {
          const categoryResponse = await fetch("/api/admin/menu", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "categories", name_ar: categoryName, name_en: categoryName, is_active: true, sort_order: categories.length + resolvedCategories.size }),
          });
          const categoryResult = await categoryResponse.json().catch(() => ({}));
          if (!categoryResponse.ok) throw new Error(categoryResult.error ?? `تعذّر إنشاء التصنيف «${categoryName}»`);
          const created = categoryResult.row ?? categoryResult;
          categoryId = String(created.$id ?? "");
          if (!categoryId) throw new Error(`تم إرسال إنشاء التصنيف «${categoryName}» لكن لم يصل معرّفه.`);
          resolvedCategories.set(categoryKey, categoryId);
        }
        setPdfProgress(`جارٍ استيراد ${imported + 1} من ${selected.length}: ${item.name}`);
        const imageId = item.image_data ? await Promise.race([uploadImportedImage(item.image_data), new Promise<string>((_, reject) => setTimeout(() => reject(new Error("انتهت مهلة رفع الصورة بعد 25 ثانية.")), 25000))]) : "";
        const response = await fetch("/api/admin/menu", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "products", category_id: categoryId, section: importSection,
            name_ar: item.name, name_en: item.name,
            description_ar: item.description ?? "", description_en: "", price: item.price,
            image_id: imageId, is_available: true, is_featured: false,
            sort_order: products.length + imported,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error ?? "فشل الحفظ");
        imported += 1;
      } catch (err) {
        failures.push(`${item.name}: ${err instanceof Error ? err.message : "فشل الحفظ"}`);
      }
    }
    setPdfBusy(false); setPdfItems([]);
    setNotice(`تم استيراد ${imported} من ${selected.length} صنفًا.${failures.length ? " توجد أصناف لم تُحفظ." : ""}`);
    if (failures.length) setError(failures.slice(0, 4).join(" — "));
    await loadData();
  }

  async function toggleStatus(kind: "categories" | "products", item: Category | Product) {
    const field = kind === "categories" ? "is_active" : "is_available";
    const current = kind === "categories"
      ? (item as Category).is_active !== false
      : (item as Product).is_available !== false;
    setError(""); setNotice("");
    const response = await fetch("/api/admin/menu", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id: item.$id, [field]: !current }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.error ?? "تعذّر تحديث الحالة."); return; }
    setNotice("تم تحديث حالة العنصر.");
    await loadData();
  }

  const categoryNames = useMemo(() => new Map(categories.map(item => [item.$id, item.name_ar])), [categories]);
  const filteredCategories = categories.filter(item =>
    (item.name_ar + " " + item.name_en).toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );
  const filteredProducts = products.filter(item =>
    (item.name_ar + " " + item.name_en).toLocaleLowerCase().includes(search.toLocaleLowerCase())
  );

  if (checking || !user) {
    return <main className="admin-auth-page"><p className="admin-auth-copy">جارٍ التحقق من صلاحيات الدخول...</p></main>;
  }

  const imageUrl = (fileId: string) =>
    `https://fra.cloud.appwrite.io/v1/storage/buckets/menu_images/files/${encodeURIComponent(fileId)}/view?project=6afac57c0019b2ee5fa0`;

  return <main className={user.readOnly ? "admin-dashboard admin-readonly" : "admin-dashboard"}>
    <header className="admin-dashboard-header">
      <Link className="admin-auth-brand" href="/">BELLA ROSES <span>✿</span></Link>
      <div className="admin-header-actions"><span className="admin-user-email">{user.email}</span><Link className="admin-tables-link" href="/admin/overview">لوحة التشغيل</Link>{user.permissions.includes("orders.read") ? <Link className="admin-tables-link" href="/admin/orders">إدارة الطلبات</Link> : null}{user.permissions.includes("orders.read") ? <Link className="admin-tables-link" href="/admin/orders/archive">أرشيف الطلبات</Link> : null}{user.permissions.includes("reports.read") ? <Link className="admin-tables-link" href="/admin/reports">تقارير المبيعات</Link> : null}{user.permissions.includes("tables.manage") ? <Link className="admin-tables-link" href="/admin/tables">إدارة الطاولات و QR</Link> : null}{user.permissions.includes("staff.manage") ? <Link className="admin-tables-link" href="/admin/staff">إدارة الموظفين</Link> : null}<Link className="admin-tables-link" href="/admin/erp">مركز ERP</Link><button onClick={logout} className="admin-logout">تسجيل الخروج</button></div>
    </header>
    <section className="admin-dashboard-content admin-menu-content">
      <p className="admin-auth-eyebrow">BELLA ROSES CONTROL CENTER</p>
      <h1>إدارة القائمة</h1>
      <p>تحكّم في تصنيفات ومنتجات بيلا روز، وتظهر التغييرات على المنيو بعد حفظها.</p>
      {user.role === "owner" && !user.readOnly ? <section className="admin-share-panel"><div><h2>رابط مشاهدة لوحة الإدارة</h2><p>مشاركة صفحات الإدارة الأصلية بصلاحية قراءة فقط، دون السماح بأي تعديل.</p><small>{shareEnabled ? "حالة المشاركة: مفعّلة" : "حالة المشاركة: متوقفة"}</small></div><div className="admin-share-actions"><button type="button" className="admin-primary-button" disabled={shareBusy} onClick={() => void createShareLink()}>{shareBusy ? "جارٍ التجهيز..." : "إنشاء / تجديد رابط المشاهدة"}</button><button type="button" className="admin-secondary-button" disabled={shareBusy} onClick={() => void disableShareLink()}>إيقاف الرابط فورًا</button></div>{shareUrl ? <div className="admin-share-url" dir="ltr"><span>{shareUrl}</span><button type="button" onClick={() => void navigator.clipboard.writeText(shareUrl).then(() => setShareMessage("تم نسخ الرابط."))}>نسخ الرابط</button></div> : null}{shareMessage ? <p className="admin-notice" role="status">{shareMessage}</p> : null}</section> : user.readOnly ? <p className="admin-notice">وضع المشاهدة فقط — جميع عمليات التعديل والحفظ معطّلة.</p> : null}

      <div className="admin-stats">
        <div><span>التصنيفات</span><strong>{categories.length}</strong></div>
        <div><span>المنتجات</span><strong>{products.length}</strong></div>
        <div><span>المتاحة</span><strong>{products.filter(item => item.is_available !== false).length}</strong></div>
      </div>

      <div className="admin-menu-toolbar">
        <div className="admin-menu-tabs">
          <button className={tab === "products" ? "active" : ""} onClick={() => { setTab("products"); setShowForm(false); setSearch(""); setError(""); }}>المنتجات</button>
          <button className={tab === "categories" ? "active" : ""} onClick={() => { setTab("categories"); setShowForm(false); setSearch(""); setError(""); }}>التصنيفات</button>
        </div>
        {tab === "products" ? <>
          <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf,.xlsx,.csv,.tsv,.txt" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void extractPdf(file); }} />
          <input ref={htmlInputRef} type="file" accept=".html,.htm,text/html" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void extractHtmlMenu(file); event.currentTarget.value = ""; }} />
          <button type="button" className="admin-secondary-button" disabled={pdfBusy} onClick={() => htmlInputRef.current?.click()}>⇧ استيراد أصناف من HTML</button>
          <button type="button" className="admin-secondary-button" disabled={pdfBusy} onClick={() => void extractPdf()}>{pdfBusy ? "جارٍ قراءة المنيو..." : "⇧ استيراد من رابط المنيو"}</button>
          <button type="button" className="admin-secondary-button" onClick={downloadMenuExcelTemplate}>⇩ تنزيل نموذج Excel</button>
          <button type="button" className="admin-secondary-button" disabled={pdfBusy} onClick={() => pdfInputRef.current?.click()}>رفع نموذج Excel أو PDF</button>
        </> : null}
        <button className="admin-primary-button" onClick={startNew}>＋ إضافة {tab === "products" ? "منتج" : "تصنيف"}</button>
      </div>

      {notice ? <p className="admin-notice" role="status">{notice}</p> : null}
      {pdfProgress ? <p className="admin-notice" role="status">{pdfProgress}</p> : null}
      {error ? <p className="admin-error-banner" role="alert">{error}</p> : null}

      {pdfItems.length ? <section className="admin-editor">
        <div className="admin-editor-heading"><h2>مراجعة الأصناف المستخرجة ({pdfItems.length})</h2><button type="button" onClick={() => setPdfItems([])} aria-label="إغلاق">×</button></div>
        <p>راجع الاسم والسعر والتصنيف، وحدد القسم الذي ستُحفظ فيه الأصناف. الأصناف المكررة غير محددة تلقائيًا.</p>
        <label className="admin-form-grid">القسم المستهدف<select value={importSection} onChange={event => setImportSection(event.target.value as "lounge" | "restaurant")} disabled={pdfBusy}><option value="lounge">اللاونج</option><option value="restaurant">المطعم</option></select></label>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>اختيار</th><th>الصورة</th><th>اسم الصنف</th><th>السعر</th><th>التصنيف</th><th>ملاحظة</th></tr></thead><tbody>
          {pdfItems.map((item, index) => <tr key={index}>
            <td><input type="checkbox" checked={item.selected} onChange={event => setPdfItems(current => current.map((row, i) => i === index ? { ...row, selected: event.target.checked } : row))} /></td>
            <td>{item.image_data ? <img src={item.image_data} alt="" style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 8 }} /> : <span className="admin-status off">بدون صورة</span>}</td>
            <td><input aria-label="اسم الصنف" value={item.name} maxLength={160} onChange={event => setPdfItems(current => current.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} /></td>
            <td><input aria-label="السعر" type="number" min="0" max="1000000" step="0.01" value={item.price} onChange={event => setPdfItems(current => current.map((row, i) => i === index ? { ...row, price: Number(event.target.value) } : row))} /></td>
            <td><select aria-label="التصنيف" value={item.category_id} onChange={event => setPdfItems(current => current.map((row, i) => i === index ? { ...row, category_id: event.target.value } : row))}><option value="">اختر تصنيفًا</option>{item.category_id === "__new__" ? <option value="__new__">إنشاء تصنيف تلقائي: {item.category_name}</option> : null}{categories.filter(category => category.is_active !== false).map(category => <option key={category.$id} value={category.$id}>{category.name_ar}</option>)}</select></td>
            <td>{item.duplicate ? <span className="admin-status off">قد يكون مكررًا</span> : item.reviewRequired ? <span className="admin-status off">{item.reviewReason}</span> : item.category_name || "راجع التصنيف"}</td>
          </tr>)}
        </tbody></table></div>
        <div className="admin-editor-actions"><button type="button" className="admin-secondary-button" onClick={() => setPdfItems([])}>إلغاء</button><button type="button" className="admin-primary-button" disabled={pdfBusy || !pdfItems.some(item => item.selected)} onClick={() => void importPdfItems()}>{pdfBusy ? "جارٍ الاستيراد..." : `استيراد المحدد (${pdfItems.filter(item => item.selected).length})`}</button></div>
      </section> : null}

      {showForm ? <form className="admin-editor" onSubmit={submitForm}>
        <div className="admin-editor-heading"><h2>{editingId ? "تعديل" : "إضافة"} {tab === "products" ? "منتج" : "تصنيف"}</h2><button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق">×</button></div>
        {tab === "categories" ? <>
          <div className="admin-form-grid">
            <label>الاسم بالعربية<input required maxLength={120} value={categoryForm.name_ar} onChange={e => setCategoryForm({ ...categoryForm, name_ar: e.target.value })} /></label>
            <label>الاسم بالإنجليزية<input required maxLength={120} dir="ltr" value={categoryForm.name_en} onChange={e => setCategoryForm({ ...categoryForm, name_en: e.target.value })} /></label>
            <label>الوصف بالعربية<textarea value={categoryForm.description_ar} onChange={e => setCategoryForm({ ...categoryForm, description_ar: e.target.value })} /></label>
            <label>الوصف بالإنجليزية<textarea dir="ltr" value={categoryForm.description_en} onChange={e => setCategoryForm({ ...categoryForm, description_en: e.target.value })} /></label>
            <label>ترتيب العرض<input type="number" step="1" value={categoryForm.sort_order} onChange={e => setCategoryForm({ ...categoryForm, sort_order: Number(e.target.value) })} /></label>
            <label className="admin-check-label"><input type="checkbox" checked={categoryForm.is_active} onChange={e => setCategoryForm({ ...categoryForm, is_active: e.target.checked })} /> تصنيف نشط</label>
          </div>
        </> : <>
          <div className="admin-form-grid">
            <label>التصنيف<select required value={productForm.category_id} onChange={e => setProductForm({ ...productForm, category_id: e.target.value })}><option value="">اختر التصنيف</option>{categories.filter(item => item.is_active !== false).map(item => <option key={item.$id} value={item.$id}>{item.name_ar}</option>)}</select></label>
            <label>السعر (ر.س)<input required type="number" min="0" max="1000000" step="0.01" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: e.target.value })} /></label>
            <label>اسم المنتج بالعربية<input required maxLength={160} value={productForm.name_ar} onChange={e => setProductForm({ ...productForm, name_ar: e.target.value })} /></label>
            <label>اسم المنتج بالإنجليزية<input required maxLength={160} dir="ltr" value={productForm.name_en} onChange={e => setProductForm({ ...productForm, name_en: e.target.value })} /></label>
            <label>الوصف بالعربية<textarea value={productForm.description_ar} onChange={e => setProductForm({ ...productForm, description_ar: e.target.value })} /></label>
            <label>الوصف بالإنجليزية<textarea dir="ltr" value={productForm.description_en} onChange={e => setProductForm({ ...productForm, description_en: e.target.value })} /></label>
            <label className="admin-file-label">صورة المنتج<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e => { setImageFile(e.target.files?.[0] ?? null); setCropX(50); setCropY(50); }} /><small>{imageFile ? imageFile.name : productForm.image_id ? "تم ربط صورة بهذا المنتج — اختر ملفًا لاستبدالها" : "JPG / PNG / WebP / AVIF — حتى 5MB"}</small></label>
            {imageFile && imagePreviewUrl ? <div className="admin-image-editor">
              <div className="admin-image-preview" onPointerDown={startCropDrag} onPointerMove={moveCropDrag} onPointerUp={endCropDrag} onPointerCancel={endCropDrag} role="group" aria-label="اسحب الصورة داخل الإطار لضبط القص"><Image src={imagePreviewUrl} alt="معاينة مباشرة للصورة بعد القص" width={1200} height={900} unoptimized draggable={false} style={{ objectFit: "cover", objectPosition: `${cropX}% ${cropY}%` }} /><span className="admin-crop-grid" aria-hidden="true" /><span className="admin-crop-hint">اسحب الصورة لضبط الجزء الظاهر</span></div>
              <div className="admin-image-controls">
                <strong>ضبط إطار الصورة</strong>
                <small>المقاس النهائي 1200 × 900 بكسل (4:3). اسحب الصورة نفسها داخل الإطار أو استخدم المؤشرات لضبط الجزء الظاهر مباشرةً.</small>
                <label>أفقي <input type="range" min="0" max="100" value={cropX} onChange={e => setCropX(Number(e.target.value))} /></label>
                <label>رأسي <input type="range" min="0" max="100" value={cropY} onChange={e => setCropY(Number(e.target.value))} /></label>
                <button type="button" className="admin-secondary-button" onClick={() => { setCropX(50); setCropY(50); }}>إعادة ضبط القص</button>
              </div>
            </div> : null}
            <label>ترتيب العرض<input type="number" step="1" value={productForm.sort_order} onChange={e => setProductForm({ ...productForm, sort_order: Number(e.target.value) })} /></label>
            <label className="admin-check-label"><input type="checkbox" checked={productForm.is_available} onChange={e => setProductForm({ ...productForm, is_available: e.target.checked })} /> متاح في المنيو</label>
            <label className="admin-check-label"><input type="checkbox" checked={productForm.is_featured} onChange={e => setProductForm({ ...productForm, is_featured: e.target.checked })} /> منتج مميز</label>
          </div>
        </>}
        <div className="admin-editor-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowForm(false)}>إلغاء</button><button className="admin-primary-button" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ البيانات"}</button></div>
      </form> : null}

      <div className="admin-list-toolbar"><input placeholder={tab === "products" ? "ابحث عن منتج..." : "ابحث عن تصنيف..."} value={search} onChange={e => setSearch(e.target.value)} /><button onClick={() => void loadData()}>↻ تحديث</button></div>
      {loading ? <div className="admin-empty-state">جارٍ تحميل بيانات القائمة...</div> : tab === "categories" ? (
        filteredCategories.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>التصنيف</th><th>الاسم الإنجليزي</th><th>المنتجات</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{filteredCategories.map(item => <tr key={item.$id}><td><strong>{item.name_ar}</strong></td><td dir="ltr">{item.name_en}</td><td>{products.filter(product => product.category_id === item.$id).length}</td><td><span className={item.is_active === false ? "admin-status off" : "admin-status"}>{item.is_active === false ? "مؤرشف" : "نشط"}</span></td><td><div className="admin-row-actions"><button onClick={() => editCategory(item)}>تعديل</button><button onClick={() => void toggleStatus("categories", item)}>{item.is_active === false ? "تفعيل" : "إيقاف"}</button></div></td></tr>)}</tbody></table></div> : <div className="admin-empty-state">لا توجد تصنيفات حتى الآن. أضف أول تصنيف من الزر أعلاه.</div>
      ) : (
        filteredProducts.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>المنتج</th><th>التصنيف</th><th>السعر</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{filteredProducts.map(item => <tr key={item.$id}><td><div className="admin-product-cell">{item.image_id ? <Image src={imageUrl(item.image_id)} alt="" width={48} height={48} unoptimized /> : <span className="admin-product-no-image">✿</span>}<div><strong>{item.name_ar}</strong><small dir="ltr">{item.name_en}</small></div></div></td><td>{categoryNames.get(item.category_id) ?? "تصنيف غير معروف"}</td><td className="admin-price">{Number(item.price).toFixed(2)} ر.س</td><td><span className={item.is_available === false ? "admin-status off" : "admin-status"}>{item.is_available === false ? "غير متاح" : "متاح"}</span></td><td><div className="admin-row-actions"><button onClick={() => editProduct(item)}>تعديل</button><button onClick={() => void toggleStatus("products", item)}>{item.is_available === false ? "إتاحة" : "إيقاف"}</button></div></td></tr>)}</tbody></table></div> : <div className="admin-empty-state">لا توجد منتجات حتى الآن. أضف منتجاتك وأسعارك الفعلية من الزر أعلاه.</div>
      )}
      <p className="admin-data-note">تُحفظ التغييرات في Appwrite. الإيقاف يؤرشف العنصر دون حذف سجلاته أو التأثير على الطلبات السابقة.</p>
    </section>
  </main>;
}

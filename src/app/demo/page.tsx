"use client";

import { useState } from "react";
import Link from "next/link";

const sections = [
  { id: "overview", label: "نظرة عامة", icon: "✦" },
  { id: "menu", label: "المنيو", icon: "❀" },
  { id: "orders", label: "الطلبات", icon: "⌁" },
  { id: "tables", label: "الطاولات", icon: "▦" },
  { id: "qr", label: "رموز QR", icon: "▧" },
  { id: "reports", label: "التقارير", icon: "▥" },
];
const products = [
  { name: "لاتيه الورد", en: "Rose Latte", category: "القهوة", price: "22.00", image: "☕" },
  { name: "سبانيش لاتيه", en: "Spanish Latte", category: "القهوة", price: "24.00", image: "🥛" },
  { name: "تشيز كيك التوت", en: "Berry Cheesecake", category: "الحلى", price: "28.00", image: "🍰" },
  { name: "موهيتو الفراولة", en: "Strawberry Mojito", category: "المشروبات", price: "21.00", image: "🍓" },
  { name: "كيكة الزعفران", en: "Saffron Cake", category: "الحلى", price: "26.00", image: "🍮" },
  { name: "آيس أمريكانو", en: "Iced Americano", category: "القهوة", price: "18.00", image: "🧋" },
];
const orders = [
  { no: "#BR-1048", table: "طاولة 04", items: "لاتيه الورد × 2، تشيز كيك", total: "72.00", status: "قيد التحضير", tone: "amber" },
  { no: "#BR-1047", table: "طاولة 02", items: "سبانيش لاتيه × 1", total: "24.00", status: "جديد", tone: "blue" },
  { no: "#BR-1046", table: "طاولة 07", items: "موهيتو، كيكة الزعفران", total: "47.00", status: "جاهز للتقديم", tone: "green" },
];
const tables = Array.from({ length: 12 }, (_, i) => ({ no: i + 1, status: i % 5 === 0 ? "متاحة" : i % 4 === 0 ? "محجوزة" : "مشغولة" }));

const styles = `
.demo-shell{min-height:100vh;background:#faf8f5;color:#302820;font-family:Arial,Tahoma,sans-serif;direction:rtl}
.demo-top{background:#332820;color:#fff;padding:10px 5vw;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px}
.demo-top strong{color:#e9c9ce;letter-spacing:2px}.demo-top span{opacity:.8}
.demo-header{padding:22px 5vw;background:#fff;border-bottom:1px solid #eee6df;display:flex;align-items:center;justify-content:space-between;gap:20px}
.demo-brand{font-family:Georgia,serif;font-size:23px;letter-spacing:3px;color:#60424a}.demo-brand small{display:block;font:10px Arial;letter-spacing:2px;color:#a58a7c;margin-top:5px}
.demo-share{border:0;background:#805866;color:white;padding:12px 19px;border-radius:30px;font-weight:700;cursor:pointer}
.demo-wrap{max-width:1180px;margin:34px auto;padding:0 22px}.demo-hero{background:linear-gradient(115deg,#47343b,#84606b);color:#fff;border-radius:22px;padding:34px 38px;display:flex;justify-content:space-between;align-items:center;gap:20px;overflow:hidden}
.demo-hero h1{font:normal 34px Georgia,serif;margin:12px 0}.demo-hero p{color:#f2e6e8;line-height:1.9;margin:0}.demo-flower{font-size:88px;color:#eacbd1;opacity:.85}
.demo-kicker{font-size:11px;letter-spacing:2px;color:#dcb9c2}
.demo-layout{display:grid;grid-template-columns:220px 1fr;gap:22px;margin-top:24px}
.demo-nav{background:#fff;border:1px solid #eee6df;border-radius:18px;padding:12px;height:max-content}
.demo-nav button{width:100%;text-align:right;border:0;background:transparent;padding:14px;border-radius:12px;color:#65564d;cursor:pointer;font-size:14px}
.demo-nav button.active{background:#f3e9eb;color:#744b59;font-weight:700}
.demo-content{background:#fff;border:1px solid #eee6df;border-radius:18px;padding:25px;min-height:390px}
.demo-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
.demo-title h2{font-size:22px;margin:0;color:#46352f}.demo-muted{color:#9b8b80;font-size:13px}
.demo-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:18px 0}
.demo-stat{background:#faf6f3;border:1px solid #f0e8e1;padding:17px;border-radius:14px}.demo-stat small{color:#95857a}.demo-stat strong{display:block;font-size:25px;margin-top:9px;color:#634954}
.demo-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:13px}
.demo-product{border:1px solid #eee8e2;border-radius:14px;overflow:hidden}.demo-product-art{height:105px;display:grid;place-items:center;background:linear-gradient(135deg,#f5e9e8,#f6eee5);font-size:42px}
.demo-product-info{padding:12px}.demo-product-info strong{display:block}.demo-product-info small{color:#9a897e}.demo-price{display:block;color:#805866;font-weight:700;margin-top:9px}
.demo-table-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.demo-table{padding:18px 8px;border:1px solid #eee5dd;border-radius:13px;text-align:center;background:#fcfaf8}.demo-table strong{display:block;font-size:20px;margin-bottom:8px}
.demo-pill{display:inline-block;padding:5px 9px;border-radius:20px;font-size:11px;background:#f5ebdc;color:#8a6738}.demo-pill.green{background:#e8f3ea;color:#4d8058}.demo-pill.blue{background:#e8eff8;color:#58769b}
.demo-row{display:grid;grid-template-columns:100px 1fr 95px 105px;gap:12px;padding:15px 0;border-bottom:1px solid #f0ebe6;align-items:center;font-size:13px}.demo-row:last-child{border:0}
.demo-qr{width:145px;height:145px;border:10px solid white;outline:1px solid #eee;display:grid;place-items:center;margin:14px auto;background:repeating-conic-gradient(#342b2c 0 25%,#fff 0 50%) 0/16px 16px;color:#fff;font-size:0}
.demo-note{margin-top:20px;padding:12px 15px;border-radius:12px;background:#fbf3ed;color:#8a6b5a;font-size:12px;line-height:1.8}
.demo-footer{text-align:center;padding:28px;color:#a08e83;font-size:12px}
@media(max-width:720px){.demo-layout{grid-template-columns:1fr}.demo-nav{display:grid;grid-template-columns:repeat(3,1fr)}.demo-nav button{text-align:center;padding:10px 4px;font-size:12px}.demo-hero{padding:25px}.demo-hero h1{font-size:25px}.demo-flower{font-size:55px}.demo-grid{grid-template-columns:repeat(2,1fr)}.demo-table-grid{grid-template-columns:repeat(3,1fr)}.demo-stats{grid-template-columns:1fr}.demo-row{grid-template-columns:80px 1fr 75px}.demo-row span:last-child{display:none}.demo-content{padding:16px}.demo-header{padding:18px 5vw}.demo-brand{font-size:18px}}
`;

export default function PublicDemoPage() {
  const [active, setActive] = useState("overview");
  const [category, setCategory] = useState("الكل");
  const [notice, setNotice] = useState("");
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "Bella Roses — النسخة التجريبية", text: "استكشف تجربة Bella Roses التفاعلية", url });
      else { await navigator.clipboard.writeText(url); setNotice("تم نسخ رابط النسخة التجريبية."); }
    } catch { setNotice("يمكنك نسخ الرابط من شريط العنوان ومشاركته."); }
  }
  const shownProducts = category === "الكل" ? products : products.filter(p => p.category === category);
  return <main className="demo-shell"><style>{styles}</style>
    <div className="demo-top"><strong>BELLA ROSES</strong><span>نسخة تجريبية للعرض فقط · بيانات توضيحية</span></div>
    <header className="demo-header"><div className="demo-brand">BELLA ROSES<small>THE ART OF HOSPITALITY</small></div><button className="demo-share" onClick={share}>↗ مشاركة العرض</button></header>
    <div className="demo-wrap">
      <section className="demo-hero"><div><div className="demo-kicker">A BEAUTIFUL EXPERIENCE</div><h1>كل التفاصيل… في تجربة واحدة.</h1><p>استكشف المنيو وإدارة الطلبات والطاولات ورموز QR<br/>من خلال عرض تفاعلي آمن لا يغيّر أي بيانات.</p></div><div className="demo-flower">✿</div></section>
      <div className="demo-layout">
        <nav className="demo-nav" aria-label="أقسام العرض">{sections.map(s=><button key={s.id} className={active===s.id?"active":""} onClick={()=>setActive(s.id)}>{s.icon}　{s.label}</button>)}</nav>
        <section className="demo-content">
          {active==="overview"&&<><div className="demo-title"><h2>لوحة مؤشرات بيلا روز</h2><span className="demo-muted">معاينة توضيحية</span></div><div className="demo-stats"><div className="demo-stat"><small>طلبات اليوم</small><strong>٤٨</strong></div><div className="demo-stat"><small>إجمالي المبيعات</small><strong>٢٬٨٤٠ ر.س</strong></div><div className="demo-stat"><small>الطاولات النشطة</small><strong>٠٨ / ١٢</strong></div></div><h3>مركز إدارة المطعم</h3><p className="demo-muted">تنقّل بين الأقسام لاستكشاف طريقة عرض البيانات وسير العمل.</p><div className="demo-note">هذه واجهة عرض ببيانات افتراضية. جميع الإجراءات التشغيلية معطّلة، ولا يتم إرسال طلبات أو حفظ تغييرات.</div></>}
          {active==="menu"&&<><div className="demo-title"><h2>قائمة بيلا روز</h2><span className="demo-muted">٦ أصناف تجريبية</span></div><div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:17}}>{["الكل","القهوة","الحلى","المشروبات"].map(c=><button key={c} onClick={()=>setCategory(c)} style={{border:"1px solid #eadfe0",borderRadius:22,padding:"8px 14px",background:category===c?"#805866":"white",color:category===c?"white":"#705d56",cursor:"pointer"}}>{c}</button>)}</div><div className="demo-grid">{shownProducts.map(p=><article className="demo-product" key={p.name}><div className="demo-product-art">{p.image}</div><div className="demo-product-info"><strong>{p.name}</strong><small>{p.en}</small><span className="demo-price">{p.price} ر.س</span></div></article>)}</div></>}
          {active==="orders"&&<><div className="demo-title"><h2>متابعة الطلبات</h2><span className="demo-muted">٣ طلبات للعرض</span></div>{orders.map(o=><div className="demo-row" key={o.no}><strong>{o.no}</strong><span>{o.table}<br/><small className="demo-muted">{o.items}</small></span><strong>{o.total} ر.س</strong><span><i className={"demo-pill "+(o.tone==="green"?"green":o.tone==="blue"?"blue":"")}>{o.status}</i></span></div>)}<div className="demo-note">تغيير حالة الطلب أو إلغاؤه غير متاح في وضع المشاهدة.</div></>}
          {active==="tables"&&<><div className="demo-title"><h2>خريطة الطاولات</h2><span className="demo-muted">١٢ طاولة تجريبية</span></div><div className="demo-table-grid">{tables.map(t=><div className="demo-table" key={t.no}><strong>{String(t.no).padStart(2,"0")}</strong><span className={"demo-pill "+(t.status==="متاحة"?"green":t.status==="محجوزة"?"blue":"")}>{t.status}</span></div>)}</div></>}
          {active==="qr"&&<><div className="demo-title"><h2>تجربة رموز QR</h2><span className="demo-muted">عرض توضيحي</span></div><div className="demo-qr" aria-label="رمز QR توضيحي">QR</div><p style={{textAlign:"center"}}>طاولة رقم ٠٤</p><p className="demo-muted" style={{textAlign:"center"}}>يمسح العميل الرمز للوصول إلى القائمة المرتبطة بالطاولة.</p><div className="demo-note">الرمز المعروض زخرفي وغير مرتبط بطاولة حقيقية.</div></>}
          {active==="reports"&&<><div className="demo-title"><h2>ملخص الأداء</h2><span className="demo-muted">أرقام افتراضية</span></div><div className="demo-stats"><div className="demo-stat"><small>مبيعات اليوم</small><strong>٢٬٨٤٠ ر.س</strong></div><div className="demo-stat"><small>متوسط الفاتورة</small><strong>٥٩ ر.س</strong></div><div className="demo-stat"><small>أكثر الأصناف طلبًا</small><strong>لاتيه الورد</strong></div></div><div style={{height:135,display:"flex",alignItems:"end",gap:12,padding:"10px 5%"}}>{[45,70,54,88,63,100,78].map((v,i)=><div key={i} style={{height:v+"%",flex:1,borderRadius:"8px 8px 2px 2px",background:"#b88d99"}}/>)}</div><div className="demo-muted" style={{textAlign:"center"}}>مؤشر مبيعات أسبوعي توضيحي</div></>}
        </section>
      </div>
    </div>
    <footer className="demo-footer">BELLA ROSES · DEMO PREVIEW <br/> <Link href="/menu" style={{color:"#805866",display:"inline-block",marginTop:8}}>زيارة المنيو العام ↗</Link></footer>
    {notice&&<div role="status" style={{position:"fixed",bottom:20,left:20,background:"#332820",color:"white",padding:"12px 18px",borderRadius:12}}>{notice}</div>}
  </main>;
}

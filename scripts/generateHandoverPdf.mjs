import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { chromium } = require("/usr/local/share/bun-global/node_modules/playwright-core");

const ROOT = process.cwd();
const OUTPUT_PDF = path.join(ROOT, "public", "system_handover_ar.pdf");

const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>الدليل الهندسي والتوثيق التقني — منظومة الأستاذة إيمان الدمشيتي</title>
<style>
  @page {
    size: A4;
    margin: 18mm 14mm 18mm 14mm;
  }

  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  body {
    font-family: "Noto Sans Arabic", "Noto Naskh Arabic", "DejaVu Sans", sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 9.2pt;
    line-height: 1.62;
    margin: 0;
    padding: 0;
    direction: rtl;
  }

  code, pre, .mono {
    font-family: "DejaVu Sans Mono", monospace;
    direction: ltr;
    unicode-bidi: isolate;
  }

  code {
    background: #f1f5f9;
    color: #1e293b;
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 8pt;
    border: 0.5pt solid #e2e8f0;
  }

  pre {
    background: #0f172a;
    color: #e2e8f0;
    padding: 9px 12px;
    border-radius: 6px;
    font-size: 7.4pt;
    line-height: 1.48;
    overflow-wrap: break-word;
    white-space: pre-wrap;
    margin: 7px 0 10px 0;
    border: 1px solid #1e293b;
    page-break-inside: avoid;
  }

  /* Cover Page */
  .cover {
    page-break-after: always;
    min-height: 256mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 18mm 14mm 14mm 14mm;
    background: linear-gradient(160deg, #0b132b 0%, #111f3f 55%, #172a52 100%);
    color: #f8fafc;
    border-radius: 8px;
    position: relative;
  }

  .cover-badge {
    display: inline-block;
    background: rgba(245, 158, 11, 0.16);
    border: 1px solid rgba(245, 158, 11, 0.55);
    color: #fcd34d;
    padding: 5px 14px;
    border-radius: 999px;
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 0.3px;
    width: fit-content;
  }

  .cover h1 {
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 26pt;
    font-weight: 700;
    line-height: 1.38;
    margin: 18px 0 12px 0;
    color: #ffffff;
  }

  .cover-sub {
    font-size: 12pt;
    color: #cbd5e1;
    line-height: 1.75;
    max-width: 92%;
    margin-bottom: 22px;
  }

  .cover-divider {
    height: 3px;
    width: 110px;
    background: linear-gradient(90deg, #f59e0b, #38bdf8);
    border-radius: 2px;
    margin: 16px 0 22px 0;
  }

  .kpi-grid {
    display: table;
    width: 100%;
    border-spacing: 8px;
    margin: 18px -8px;
  }

  .kpi-card {
    display: table-cell;
    width: 25%;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 8px;
    padding: 12px 10px;
    text-align: center;
  }

  .kpi-num {
    font-family: "DejaVu Sans Mono", monospace;
    font-size: 18pt;
    font-weight: 700;
    color: #fcd34d;
    display: block;
    direction: ltr;
  }

  .kpi-label {
    font-size: 7.8pt;
    color: #cbd5e1;
    margin-top: 3px;
    display: block;
  }

  .cover-meta {
    border-top: 1px solid rgba(148, 163, 184, 0.25);
    padding-top: 14px;
    font-size: 8.5pt;
    color: #cbd5e1;
    display: table;
    width: 100%;
  }

  .cover-meta-cell {
    display: table-cell;
    width: 50%;
    vertical-align: top;
    line-height: 1.7;
  }

  /* Headings */
  h2 {
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 13.5pt;
    font-weight: 700;
    color: #0b132b;
    border-right: 4px solid #1d4ed8;
    padding: 5px 10px 5px 6px;
    background: #eff6ff;
    border-radius: 4px 0 0 4px;
    margin: 18px 0 10px 0;
    page-break-after: avoid;
  }

  h2 .sec-num {
    color: #1d4ed8;
    margin-left: 6px;
    font-family: "DejaVu Sans Mono", monospace;
  }

  h3 {
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 10.3pt;
    font-weight: 700;
    color: #1e293b;
    margin: 13px 0 6px 0;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 3px;
    page-break-after: avoid;
  }

  h4 {
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 9.2pt;
    font-weight: 700;
    color: #334155;
    margin: 9px 0 4px 0;
    page-break-after: avoid;
  }

  p {
    margin: 4px 0 7px 0;
    text-align: justify;
  }

  ul, ol {
    margin: 4px 0 8px 0;
    padding-right: 18px;
  }

  li {
    margin-bottom: 3px;
  }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 7px 0 11px 0;
    font-size: 7.75pt;
    line-height: 1.48;
  }

  thead {
    display: table-header-group;
  }

  tr {
    page-break-inside: avoid;
  }

  th {
    background: #0f172a;
    color: #f8fafc;
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-weight: 700;
    text-align: right;
    padding: 5px 6px;
    border: 0.5pt solid #0f172a;
    font-size: 7.6pt;
  }

  td {
    padding: 4.5px 6px;
    border: 0.5pt solid #cbd5e1;
    vertical-align: top;
    text-align: right;
    word-wrap: break-word;
  }

  tbody tr:nth-child(even) td {
    background: #f8fafc;
  }

  /* Badges */
  .badge {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 3px;
    font-size: 6.9pt;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-crit { background: #fee2e2; color: #991b1b; border: 0.5pt solid #fca5a5; }
  .b-high { background: #ffedd5; color: #9a3412; border: 0.5pt solid #fdba74; }
  .b-med  { background: #fef9c3; color: #854d0e; border: 0.5pt solid #fde047; }
  .b-debt { background: #e0f2fe; color: #075985; border: 0.5pt solid #7dd3fc; }
  .b-ok   { background: #dcfce7; color: #166534; border: 0.5pt solid #86efac; }
  .b-get  { background: #dbeafe; color: #1e40af; border: 0.5pt solid #93c5fd; font-family: "DejaVu Sans Mono", monospace; direction: ltr; }
  .b-post { background: #dcfce7; color: #166534; border: 0.5pt solid #86efac; font-family: "DejaVu Sans Mono", monospace; direction: ltr; }
  .b-del  { background: #fee2e2; color: #991b1b; border: 0.5pt solid #fca5a5; font-family: "DejaVu Sans Mono", monospace; direction: ltr; }
  .b-all  { background: #f3e8ff; color: #6b21a8; border: 0.5pt solid #d8b4fe; font-family: "DejaVu Sans Mono", monospace; direction: ltr; }

  /* Callouts */
  .callout {
    padding: 8px 11px;
    border-radius: 5px;
    margin: 8px 0;
    font-size: 8.3pt;
    line-height: 1.58;
    page-break-inside: avoid;
  }
  .callout-info { background: #eff6ff; border-right: 3.5px solid #2563eb; color: #1e3a8a; }
  .callout-warn { background: #fffbeb; border-right: 3.5px solid #d97706; color: #78350f; }
  .callout-danger { background: #fef2f2; border-right: 3.5px solid #dc2626; color: #7f1d1d; }
  .callout-ok { background: #f0fdf4; border-right: 3.5px solid #16a34a; color: #14532d; }

  /* TOC */
  .toc-box {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 12px 16px;
    margin: 8px 0 14px 0;
  }
  .toc-grid {
    display: table;
    width: 100%;
    border-spacing: 6px 3px;
  }
  .toc-row {
    display: table-row;
  }
  .toc-cell {
    display: table-cell;
    width: 50%;
    padding: 3px 6px;
    border-bottom: 0.5pt dashed #cbd5e1;
    font-size: 8.6pt;
  }
  .toc-num {
    color: #1d4ed8;
    font-weight: 700;
    font-family: "DejaVu Sans Mono", monospace;
    margin-left: 5px;
  }

  /* Bug Card */
  .bug-card {
    border: 0.8pt solid #cbd5e1;
    border-radius: 6px;
    padding: 8px 10px;
    margin: 7px 0;
    background: #ffffff;
    page-break-inside: avoid;
  }
  .bug-card.crit { border-right: 4px solid #dc2626; background: #fffdfd; }
  .bug-card.high { border-right: 4px solid #ea580c; background: #fffdf9; }
  .bug-card.med  { border-right: 4px solid #ca8a04; background: #fefef8; }
  .bug-card.debt { border-right: 4px solid #0284c7; background: #f8fcff; }
  .bug-head {
    font-family: "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif;
    font-size: 8.9pt;
    font-weight: 700;
    color: #0f172a;
    margin-bottom: 3px;
  }
  .bug-meta {
    font-size: 7.4pt;
    color: #475569;
    margin-bottom: 3px;
  }
  .bug-body {
    font-size: 8pt;
    line-height: 1.54;
    color: #1e293b;
  }

  /* Architecture Diagram */
  .diagram-wrap {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    padding: 10px;
    margin: 8px 0 12px 0;
    text-align: center;
    page-break-inside: avoid;
  }

  .page-break {
    page-break-before: always;
  }

  .small-text {
    font-size: 7.6pt;
    color: #475569;
  }

  .two-col {
    display: table;
    width: 100%;
    border-spacing: 8px 0;
    margin: 4px -8px;
  }
  .col {
    display: table-cell;
    width: 50%;
    vertical-align: top;
  }

  .func-box {
    border: 0.6pt solid #cbd5e1;
    border-right: 3px solid #3b82f6;
    border-radius: 4px;
    padding: 6px 9px;
    margin: 6px 0;
    background: #fafcff;
    page-break-inside: avoid;
  }
  .func-title {
    font-family: "DejaVu Sans Mono", monospace;
    font-size: 8pt;
    font-weight: 700;
    color: #1e3a8a;
    direction: ltr;
    text-align: left;
    margin-bottom: 2px;
  }
  .func-desc {
    font-size: 8pt;
    line-height: 1.52;
    color: #1e293b;
  }
</style>
</head>
<body>

<!-- ===================== COVER PAGE ===================== -->
<div class="cover">
  <div>
    <div class="cover-badge">وثيقة تسليم هندسي وتوثيق تقني شامل • ENGINEERING HANDOVER</div>
    <h1>منظومة الأستاذة إيمان الدمشيتي<br/>لإدارة طلاب الرياضيات</h1>
    <div class="cover-divider"></div>
    <p class="cover-sub">
      دليل هندسي مرجعي شامل ومفصل يوثق جميع الأدوات، التقنيات، الهيكل المعماري، خريطة الملفات الكاملة،
      قواعد البيانات (Supabase &amp; Firebase &amp; IndexedDB)، واجهات الخادم البرمجية (APIs)، آلية عمل الدوال الجوهرية،
      وتقرير دقيق بالأخطاء الفعلية والمخاطر الأمنية والديون التقنية لمساعدة المهندس المستلم على الصيانة والتطوير فوراً.
    </p>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-num">73</span>
        <span class="kpi-label">ملف مصدري داخل <code>src/</code></span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">33</span>
        <span class="kpi-label">مكوّن واجهة React</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">1,820</span>
        <span class="kpi-label">سطر في خادم <code>server.ts</code></span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">729</span>
        <span class="kpi-label">طالب في الحالة الحية</span>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-num">7</span>
        <span class="kpi-label">جداول Supabase PostgreSQL</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">8</span>
        <span class="kpi-label">مجموعات Firestore</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">22+</span>
        <span class="kpi-label">نقطة نهاية API / SSE</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-num">14</span>
        <span class="kpi-label">ملاحظة خطأ ودين تقني مرصود</span>
      </div>
    </div>
  </div>

  <div class="cover-meta">
    <div class="cover-meta-cell">
      <div><strong>المستودع الأصلي:</strong> <code style="background:rgba(255,255,255,0.12);color:#e2e8f0;border-color:rgba(255,255,255,0.2);">alsaied5956-hue/system-MS-Eman-Eldamshity</code></div>
      <div><strong>بيئة التشغيل:</strong> Node.js 22 / npm / Port 3000 (0.0.0.0)</div>
      <div><strong>قاعدة Firestore:</strong> <code style="background:rgba(255,255,255,0.12);color:#e2e8f0;border-color:rgba(255,255,255,0.2);">ai-studio-310a44ff-94b7-4761-a048-94281283abc2</code></div>
    </div>
    <div class="cover-meta-cell" style="text-align:left;">
      <div><strong>تاريخ إعداد التوثيق:</strong> 25 ديسمبر 2026</div>
      <div><strong>حالة البناء:</strong> <span style="color:#4ade80;font-weight:700;">Build &amp; TypeScript Lint PASS</span></div>
      <div><strong>اللغة والاتجاه:</strong> عربي RTL — متكامل PWA</div>
    </div>
  </div>
</div>

<!-- ===================== SECTION 1: EXEC SUMMARY & TOC ===================== -->
<h2><span class="sec-num">01</span> الملخص التنفيذي وفهرس المحتويات</h2>

<p>
  <strong>منظومة الأستاذة إيمان الدمشيتي</strong> هي تطبيق ويب متكامل (Full-Stack SPA + Express Server) مصمم لإدارة مراكز
  الدروس الخصوصية لمادة الرياضيات بقدرة تشغيل عالية السرعة تدعم مئات الطلاب (حوالي 729 طالباً حالياً، ومصممة للاستيعاب حتى 900+ طالب).
  تجمع المنظومة بين: مسح باركود الحضور (سكانر أجهزة مادية + كاميرا الموبايل)، نظام تعويض الحصص المتبادلة بين الأيام،
  إدارة المصروفات والخصومات وسجل الطالب المالي، رصد الدرجات والامتحانات والواجبات، نظام الإنذار المبكر، شهادات التفوق والطباعة الحرارية/PDF،
  تكامل Excel وملفات جهات الاتصال vCard، المراسلة الداخلية وروابط واتساب المباشرة، وتحليلات ذكية مدعومة بـ <strong>Gemini AI</strong> عبر الخادم.
</p>

<div class="callout callout-info">
  <strong>السمة المعمارية الأهم في هذا المشروع:</strong> يعتمد النظام على معمارية <strong>مزامنة ثلاثية هجينة (Hybrid Multi-Layer Sync)</strong>
  تدمج بين <strong>Supabase PostgreSQL + Realtime CDC</strong> (كمصدر بيانات علائقي أساسي)، و<strong>Firebase Firestore + RTDB</strong>
  (كمزامنة احتياطية وبث لحظي للأحداث)، و<strong>خادم Express SSE المحلي</strong> (كمحور سريع جداً يقلل استهلاك حصص Firestore المجانية)،
  إضافةً إلى <strong>طبقة Offline-First</strong> عبر <code>IndexedDB</code> و<code>localStorage</code> و<code>BroadcastChannel</code>.
  هذه القوة في التعددية هي نفسها أكبر مصدر للتعقيد والأخطاء الحالية الموثقة بالتفصيل في القسم (09).
</div>

<div class="toc-box">
  <h4 style="margin-top:0;color:#0f172a;">محتويات الدليل الهندسي</h4>
  <div class="toc-grid">
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">01</span> الملخص التنفيذي وفهرس المحتويات</div>
      <div class="toc-cell"><span class="toc-num">07</span> نقاط النهاية في الخادم (<code>server.ts</code> APIs)</div>
    </div>
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">02</span> التقنيات والحزم والأدوات المستخدمة</div>
      <div class="toc-cell"><span class="toc-num">08</span> شرح تفصيلي للدوال الأساسية وكيف تعمل</div>
    </div>
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">03</span> الهيكل المعماري وتدفق البيانات</div>
      <div class="toc-cell"><span class="toc-num">09</span> تقرير الأخطاء الحقيقية والمخاطر الأمنية</div>
    </div>
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">04</span> خريطة الملفات الكاملة للمشروع</div>
      <div class="toc-cell"><span class="toc-num">10</span> دليل التشغيل، المتغيرات البيئية، والنشر</div>
    </div>
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">05</span> توثيق مكونات الواجهة الـ 33 والسكربتات</div>
      <div class="toc-cell"><span class="toc-num">11</span> خارطة طريق الإصلاح للمهندس المستلم</div>
    </div>
    <div class="toc-row">
      <div class="toc-cell"><span class="toc-num">06</span> قواعد البيانات والجداول والتخزين المحلي</div>
      <div class="toc-cell"><span class="toc-num">✓</span> مراجع أسطر دقيقة مستخرجة من الكود الفعلي</div>
    </div>
  </div>
</div>

<!-- ===================== SECTION 2: TECH STACK ===================== -->
<h2><span class="sec-num">02</span> التقنيات والحزم والأدوات المستخدمة (<code>package.json</code>)</h2>

<p>يعمل المشروع بـ <code>"type": "module"</code> على بيئة Node.js 22 ومدير الحزم <code>npm</code> (تم حذف <code>bun.lock</code> عند الترحيل).
فيما يلي جميع الحزم المثبتة ودورها الفعلي في النظام:</p>

<table>
  <thead>
    <tr>
      <th style="width:24%;">الحزمة / الأداة</th>
      <th style="width:12%;">الإصدار</th>
      <th style="width:14%;">النوع</th>
      <th style="width:50%;">الدور الفعلي داخل المنظومة</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><code>react</code> / <code>react-dom</code></td><td class="mono">^19.0.1</td><td>واجهة أمامية</td><td>بناء تطبيق SPA بالكامل باستخدام Hooks والمكونات الوظيفية (Functional Components).</td></tr>
    <tr><td><code>typescript</code></td><td class="mono">~5.8.2</td><td>لغة برمجة</td><td>فحص الأنواع (<code>tsc --noEmit</code>)؛ إعداد <code>tsconfig.json</code> بدون <code>strict: true</code> حالياً.</td></tr>
    <tr><td><code>vite</code> / <code>@vitejs/plugin-react</code></td><td class="mono">^6.2.3 / ^5.0.4</td><td>أداة بناء</td><td>بناء الواجهة الأمامية وربطها كـ middleware داخل Express في وضع التطوير.</td></tr>
    <tr><td><code>tailwindcss</code> / <code>@tailwindcss/vite</code></td><td class="mono">^4.1.14</td><td>تصميم CSS</td><td>تنسيق RTL سريع مع دعم الوضع الداكن/الفاتح عبر <code>data-theme</code> في <code>src/index.css</code>.</td></tr>
    <tr><td><code>express</code> / <code>@types/express</code></td><td class="mono">^4.21.2 / ^4.17.21</td><td>خادم خلفي</td><td>تقديم APIs التزامن، بروكسي Supabase، قنوات SSE، محاور أجهزة الدخول/الخروج، واستدعاءات Gemini.</td></tr>
    <tr><td><code>@supabase/supabase-js</code></td><td class="mono">^2.116.0</td><td>قاعدة بيانات وبث</td><td>الاتصال بـ PostgreSQL (7 جداول) + WebSockets Broadcast + Postgres CDC + Presence.</td></tr>
    <tr><td><code>firebase</code></td><td class="mono">^12.18.0</td><td>سحابة ومزامنة</td><td>Firestore (تخزين لقطات مضغوطة + مجموعات مقسمة) + Anonymous Auth + Realtime Database (RTDB).</td></tr>
    <tr><td><code>@google/genai</code></td><td class="mono">^2.4.0</td><td>ذكاء اصطناعي</td><td>توليد تشخيص أداء الطلاب ورسائل المتابعة الذكية من الخادم فقط (<code>gemini-3.8-flash</code>).</td></tr>
    <tr><td><code>lucide-react</code></td><td class="mono">^0.546.0</td><td>أيقونات</td><td>أيقونات الواجهة المستخدمة في الشريط الجانبي، القوائم، المودالات، وحالات المزامنة.</td></tr>
    <tr><td><code>motion</code></td><td class="mono">^12.23.24</td><td>حركة وانتقالات</td><td>مكتبة Framer Motion الحديثة لتحريك النوافذ والعناصر التفاعلية.</td></tr>
    <tr><td><code>xlsx</code></td><td class="mono">^0.18.5</td><td>ملفات Excel</td><td>استيراد قوائم الطلاب وتصدير الحضور والدرجات والمديونيات والمالية إلى <code>.xlsx</code>.</td></tr>
    <tr><td><code>qrcode</code> / <code>@types/qrcode</code></td><td class="mono">^1.5.4 / ^1.5.6</td><td>أكواد QR</td><td>توليد رموز QR لكروت الطلاب وربط الأجهزة.</td></tr>
    <tr><td><code>canvas-confetti</code></td><td class="mono">^1.9.4</td><td>تأثيرات</td><td>احتفالات بصرية عند إصدار شهادات التفوق أو إتمام المهام.</td></tr>
    <tr><td><code>dotenv</code></td><td class="mono">^17.2.3</td><td>متغيرات بيئية</td><td>تحميل متغيرات <code>.env</code> في السكربتات أو بيئة التشغيل.</td></tr>
    <tr><td><code>tsx</code> / <code>esbuild</code></td><td class="mono">^4.21.0 / ^0.25.0</td><td>تشغيل وبناء</td><td><code>tsx server.ts</code> للتطوير، و<code>esbuild</code> لحزم الخادم إلى <code>dist/server.cjs</code> عند البناء.</td></tr>
  </tbody>
</table>

<h4>الأوامر (NPM Scripts)</h4>
<ul>
  <li><code>npm run dev</code> → يشغل <code>tsx server.ts</code> (خادم Express + Vite middleware على <code>0.0.0.0:3000</code>).</li>
  <li><code>npm run build</code> → ينفذ <code>vite build</code> ثم يحزم الخادم عبر <code>esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs</code>.</li>
  <li><code>npm run start</code> → <code>node server.ts</code> (متطلب نشر المنصة الكاملة — يلاحظ أن Node 22 يقوم بتشغيل TypeScript مع strip-types أو يُشغّل <code>dist/server.cjs</code>).</li>
  <li><code>npm run lint</code> → يشغل <code>tsc --noEmit</code> لفحص أخطاء TypeScript دون إخراج ملفات.</li>
  <li><code>npm run clean</code> → يحذف <code>dist</code> و<code>server.js</code>.</li>
</ul>

<!-- ===================== SECTION 3: ARCHITECTURE ===================== -->
<h2><span class="sec-num">03</span> الهيكل المعماري وتدفق البيانات (Architecture &amp; Data Flow)</h2>

<p>
  النظام مصمم للعمل في وضعين متوازيين: <strong>(1) الموقع الموحد (Unified Center Hub)</strong> الذي يجمع جميع شاشات المعلمة والمساعدين على حالة مركزية واحدة
  للحضور والدرجات والمالية، و<strong>(2) نظام الأجهزة المستقلة (Independent Gate Devices)</strong> المخصص لأجهزة البوابات لتسجيل حركات (دخول / خروج) معزولة لكل جهاز عبر <code>deviceId</code>.
</p>

<div class="diagram-wrap">
  <svg width="100%" viewBox="0 0 760 325" xmlns="http://www.w3.org/2000/svg" style="font-family:'Noto Sans Arabic','DejaVu Sans',sans-serif;">
    <defs>
      <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
      </marker>
    </defs>

    <!-- Background zones -->
    <rect x="8" y="8" width="744" height="84" rx="8" fill="#eff6ff" stroke="#93c5fd" stroke-width="1.2"/>
    <text x="740" y="25" font-size="10" font-weight="700" fill="#1e40af" text-anchor="end">طبقة العميل — React 19 SPA + PWA (Port 3000)</text>

    <rect x="20" y="34" width="165" height="48" rx="6" fill="#ffffff" stroke="#2563eb"/>
    <text x="102" y="54" font-size="9.5" font-weight="700" fill="#0f172a" text-anchor="middle">33 مكون واجهة (UI)</text>
    <text x="102" y="70" font-size="7.5" fill="#475569" text-anchor="middle">Scanner / Reports / Financials</text>

    <rect x="200" y="34" width="165" height="48" rx="6" fill="#ffffff" stroke="#2563eb"/>
    <text x="282" y="54" font-size="9.5" font-weight="700" fill="#0f172a" text-anchor="middle">DualSync + Mutation</text>
    <text x="282" y="70" font-size="7.5" fill="#475569" text-anchor="middle">dualSync.ts / cloud* Services</text>

    <rect x="380" y="34" width="175" height="48" rx="6" fill="#ffffff" stroke="#2563eb"/>
    <text x="467" y="54" font-size="9.5" font-weight="700" fill="#0f172a" text-anchor="middle">Offline-First Architecture</text>
    <text x="467" y="70" font-size="7.5" fill="#475569" text-anchor="middle">HLC / WAL / Tombstones / Ledger</text>

    <rect x="570" y="34" width="168" height="48" rx="6" fill="#ffffff" stroke="#2563eb"/>
    <text x="654" y="54" font-size="9.5" font-weight="700" fill="#0f172a" text-anchor="middle">التخزين المحلي بالمتصفح</text>
    <text x="654" y="70" font-size="7.5" fill="#475569" text-anchor="middle">IndexedDB ×2 / LocalStorage / SW</text>

    <!-- Arrows top horizontal -->
    <line x1="185" y1="58" x2="200" y2="58" stroke="#475569" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="365" y1="58" x2="380" y2="58" stroke="#475569" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="555" y1="58" x2="570" y2="58" stroke="#475569" stroke-width="1.2" marker-end="url(#arr)"/>

    <!-- Middle Layer: Express Server -->
    <rect x="8" y="118" width="744" height="78" rx="8" fill="#fefce8" stroke="#facc15" stroke-width="1.2"/>
    <text x="740" y="135" font-size="10" font-weight="700" fill="#854d0e" text-anchor="end">طبقة الخادم — Express Server (server.ts — 1,820 سطر)</text>

    <rect x="20" y="143" width="165" height="44" rx="6" fill="#ffffff" stroke="#d97706"/>
    <text x="102" y="162" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">Unified Sync Hub (SSE)</text>
    <text x="102" y="177" font-size="7.2" fill="#475569" text-anchor="middle">/api/sync/* + data/*.json</text>

    <rect x="200" y="143" width="165" height="44" rx="6" fill="#ffffff" stroke="#d97706"/>
    <text x="282" y="162" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">Isolated Devices Hub</text>
    <text x="282" y="177" font-size="7.2" fill="#475569" text-anchor="middle">/api/devices/:id/* + Entry/Exit</text>

    <rect x="380" y="143" width="175" height="44" rx="6" fill="#ffffff" stroke="#d97706"/>
    <text x="467" y="162" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">Supabase CORS Proxy</text>
    <text x="467" y="177" font-size="7.2" fill="#475569" text-anchor="middle">/api/supabase-proxy/*</text>

    <rect x="570" y="143" width="168" height="44" rx="6" fill="#ffffff" stroke="#d97706"/>
    <text x="654" y="162" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">AI &amp; Push Dispatch</text>
    <text x="654" y="177" font-size="7.2" fill="#475569" text-anchor="middle">/api/ai/* + /api/notifications/*</text>

    <!-- Bottom Layer: Cloud Services -->
    <rect x="8" y="222" width="744" height="90" rx="8" fill="#f0fdf4" stroke="#86efac" stroke-width="1.2"/>
    <text x="740" y="239" font-size="10" font-weight="700" fill="#166534" text-anchor="end">طبقة السحابة والخدمات الخارجية (Cloud Persistence &amp; AI)</text>

    <rect x="20" y="248" width="230" height="54" rx="6" fill="#ffffff" stroke="#16a34a"/>
    <text x="135" y="268" font-size="9.5" font-weight="700" fill="#14532d" text-anchor="middle">Supabase PostgreSQL + Realtime</text>
    <text x="135" y="283" font-size="7.4" fill="#475569" text-anchor="middle">7 جداول • WebSocket CDC • Presence</text>
    <text x="135" y="295" font-size="7" fill="#64748b" text-anchor="middle">المصدر العلائقي الأساسي للحقيقة</text>

    <rect x="266" y="248" width="230" height="54" rx="6" fill="#ffffff" stroke="#16a34a"/>
    <text x="381" y="268" font-size="9.5" font-weight="700" fill="#14532d" text-anchor="middle">Firebase Firestore + RTDB</text>
    <text x="381" y="283" font-size="7.4" fill="#475569" text-anchor="middle">system_state (GZIP) + Collections</text>
    <text x="381" y="295" font-size="7" fill="#64748b" text-anchor="middle">مزامنة احتياطية + حارس كوتا Quota Guard</text>

    <rect x="512" y="248" width="226" height="54" rx="6" fill="#ffffff" stroke="#16a34a"/>
    <text x="625" y="268" font-size="9.5" font-weight="700" fill="#14532d" text-anchor="middle">Google Gemini AI API</text>
    <text x="625" y="283" font-size="7.4" fill="#475569" text-anchor="middle">gemini-3.8-flash • Queue + Backoff</text>
    <text x="625" y="295" font-size="7" fill="#64748b" text-anchor="middle">Fallback محلي إذا غاب GEMINI_API_KEY</text>

    <!-- Vertical connectors -->
    <line x1="250" y1="92" x2="250" y2="118" stroke="#475569" stroke-width="1.3" marker-end="url(#arr)"/>
    <line x1="467" y1="92" x2="467" y2="118" stroke="#475569" stroke-width="1.3" marker-end="url(#arr)"/>
    <line x1="135" y1="196" x2="135" y2="222" stroke="#475569" stroke-width="1.3" marker-end="url(#arr)"/>
    <line x1="381" y1="196" x2="381" y2="222" stroke="#475569" stroke-width="1.3" marker-end="url(#arr)"/>
    <line x1="625" y1="196" x2="625" y2="222" stroke="#475569" stroke-width="1.3" marker-end="url(#arr)"/>
  </svg>
  <div class="small-text">شكل (1): المخطط المعماري الكامل للطبقات الثلاث (العميل — الخادم الوسيط — الخدمات السحابية)</div>
</div>

<h3>دورة حياة عملية مسح باركود طالب (Scan Pipeline)</h3>
<ol>
  <li>المستخدم يمسح كارت الطالب (قارئ USB/Bluetooth يكتب في حقل البحث أو عبر كاميرا <code>CameraScannerModal.tsx</code>).</li>
  <li>يتحقق <code>AttendanceScanner.tsx</code> / <code>scannerHandler.ts</code> من وجود الطالب ومطابقة الصف، ويحسب حالة (<code>حضور</code> / <code>تأخير</code>) حسب <code>activeSessionSlotId</code>.</li>
  <li>تُحدَّث واجهة React فوراً مع صوت تنبيه (<code>playBeep</code> / <code>speakArabicGreeting</code>) وتُسجَّل الحركة محلياً في <code>localStorage</code> + <code>WAL</code> + <code>BroadcastChannel</code> (لتزامن التبويبات في 0ms).</li>
  <li>يُستدعى <code>cloudRecordAttendance()</code> لحفظ السجل في Supabase <code>attendance_logs</code> (<code>onConflict: "student_id,date_key"</code>) ثم يُطلق إشعار FCM عبر الخلفية.</li>
  <li>يُستدعى <code>dualSyncLiveScan()</code> بالتوازي لبث الحدث على: Supabase Realtime Broadcast، وFirebase RTDB، وخادم Express (<code>/api/sync/live-scan</code>)، ومستند Firestore <code>attendance_records/{dateKey}_{barcode}</code>، و<code>live_events/today</code>، وAPI الأجهزة المستقلة (<code>/api/devices/:id/scan</code>)، و<code>emitParentNotification()</code>.</li>
  <li>الأجهزة الأخرى المتصلة تستقبل التغيير لحظياً عبر <code>useGlobalRealtimeSync</code> (Postgres CDC) أو SSE (<code>/api/sync/events</code>) وتُحدِّث حالة React دون إعادة تحميل الصفحة.</li>
</ol>

<!-- ===================== SECTION 4: COMPLETE FILE MAP ===================== -->
<h2 class="page-break"><span class="sec-num">04</span> خريطة الملفات الكاملة للمشروع</h2>

<h3>4.1 ملفات الجذر والإعدادات (Root Files)</h3>
<table>
  <thead>
    <tr><th style="width:28%;">المسار</th><th style="width:13%;">الأسطر/الحجم</th><th style="width:59%;">الوظيفة الدقيقة</th></tr>
  </thead>
  <tbody>
    <tr><td><code>server.ts</code></td><td class="mono">1,820L</td><td>خادم Express الكامل: مزامنة SSE، بروكسي Supabase، جسر Firestore، محاور الأجهزة المستقلة، مسارات الذكاء الاصطناعي، وبث الإشعارات، ويحمل Vite middleware في التطوير.</td></tr>
    <tr><td><code>vite.config.ts</code></td><td class="mono">25L</td><td>إعداد Vite 6 مع <code>@vitejs/plugin-react</code> و<code>@tailwindcss/vite</code>، المنفذ 3000، <code>host: 0.0.0.0</code>، <code>envPrefix: ['VITE_', 'NEXT_PUBLIC_']</code>.</td></tr>
    <tr><td><code>tsconfig.json</code></td><td class="mono">27L</td><td>إعداد TypeScript (<code>ES2022</code>، <code>bundler</code>، <code>react-jsx</code>، <code>noEmit</code>، بدون <code>strict</code>).</td></tr>
    <tr><td><code>package.json</code></td><td class="mono">44L</td><td>الحزم والأوامر (<code>dev</code>, <code>build</code>, <code>start</code>, <code>lint</code>, <code>clean</code>).</td></tr>
    <tr><td><code>index.html</code></td><td class="mono">22L</td><td>نقطة الدخول HTML باتجاه RTL وخطوط Cairo / Readex Pro وربط <code>manifest.json</code>.</td></tr>
    <tr><td><code>metadata.json</code></td><td class="mono">9L</td><td>الاسم والوصف وصلاحية <code>camera</code> وقدرة <code>MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API</code>.</td></tr>
    <tr><td><code>firebase-applet-config.json</code></td><td class="mono">12L</td><td>إعداد مشروع Firebase (<code>ai-studio-applet-webapp-dffd3</code>) ومعرف قاعدة Firestore.</td></tr>
    <tr><td><code>firebase-blueprint.json</code></td><td class="mono">90L</td><td>توصيف مخطط كياني <code>SystemState</code> و<code>LiveEvent</code> في Firestore.</td></tr>
    <tr><td><code>firestore.rules</code></td><td class="mono">41L</td><td>قواعد أمان Firestore — حالياً مفتوحة بالكامل <code>allow read, write, delete: if true</code>!</td></tr>
    <tr><td><code>supabase_schema.sql</code></td><td class="mono">225L</td><td>سكريبت DDL لإنشاء الـ 7 جداول + الفهارس + Realtime + RLS + Trigger التحديث التلقائي.</td></tr>
    <tr><td><code>supabaseClient.js</code></td><td class="mono">291L</td><td>ملف عميل Supabase قديم/منفصل للاستخدام المباشر (CDN/Codespaces) غير مستخدم في التطبيق الرئيسي.</td></tr>
    <tr><td><code>vercel.json</code></td><td class="mono">9L</td><td>إعادة توجيه كل المسارات إلى <code>/index.html</code> (ملف legacy لا يؤثر على خادم Express).</td></tr>
    <tr><td><code>.env.example</code></td><td class="mono">18L</td><td>قائمة المتغيرات البيئية المطلوبة (تم تحديثها لتشمل <code>GEMINI_API_KEY</code> وجميع مفاتيح Firebase/Supabase).</td></tr>
    <tr><td><code>public/manifest.json</code></td><td class="mono">17L</td><td>تعريف PWA للتثبيت على الجوال وسطح المكتب.</td></tr>
    <tr><td><code>public/sw.js</code></td><td class="mono">81L</td><td>Service Worker للعمل دون اتصال (Offline caching).</td></tr>
    <tr><td><code>data/center_live_state.json</code></td><td class="mono">620.4 KB</td><td>ملف الحالة الحية الذي يقرأه ويكتبه <code>server.ts</code> (يضم 729 طالب، 64 يوم حضور، 12 شهر مدفوعات).</td></tr>
    <tr><td><code>src/data/centerBackup.json</code></td><td class="mono">1,425.8 KB</td><td>نسخة احتياطية ضخمة (41,565 سطر، 728 طالب) مُضمّنة بالخطأ مباشرة داخل حزمة المتصفح!</td></tr>
  </tbody>
</table>

<h3>4.2 ملفات المعمارية، الخدمات، الهوكات، والخادم</h3>
<table>
  <thead>
    <tr><th style="width:33%;">المسار</th><th style="width:10%;">الأسطر</th><th style="width:57%;">الوظيفة وأهم الصادرات</th></tr>
  </thead>
  <tbody>
    <tr><td><code>src/App.tsx</code></td><td class="mono">—</td><td>الجذر الرئيسي للتطبيق: يدير الجلسة (<code>sessionStorage</code>)، التبويبات الـ 17، حفظ موضع التمرير لكل تبويب، الثيم، المزامنة الحية والمزدوجة، وفتح المودالات.</td></tr>
    <tr><td><code>src/main.tsx</code></td><td class="mono">20L</td><td>تحميل React Root وتسجيل Service Worker (<code>/sw.js</code>).</td></tr>
    <tr><td><code>src/types.ts</code></td><td class="mono">235L</td><td>جميع الأنواع: <code>Student</code>, <code>PaymentRecord</code>, <code>AttendanceStatus</code>, <code>UserAccount</code>, <code>PermissionKey</code>, <code>TabKey</code>, <code>TabType</code>, <code>PlatformMessage</code>, <code>DeviceInfo</code>.</td></tr>
    <tr><td><code>src/lib/supabase.ts</code></td><td class="mono">54L</td><td>نسخة ثانية مبسطة من عميل Supabase (بدون <code>resilientSupabaseFetch</code> Proxy).</td></tr>
    <tr><td><code>src/server/geminiService.ts</code></td><td class="mono">579L</td><td>خدمة Gemini AI على الخادم فقط: <code>analyzeStudentPerformance</code>, <code>generateSmartNotification</code>, <code>getAiServiceHealth</code> مع Semaphore وBackoff وCache.</td></tr>
    <tr><td><code>src/hooks/useGlobalRealtimeSync.ts</code></td><td class="mono">636L</td><td>هوك الاشتراك في Supabase <code>postgres_changes</code> لكل الجداول الستة + <code>presence</code> لعد الأجهزة المتصلة + منع التكرار (dedup).</td></tr>
    <tr><td><code>src/services/supabaseMutationService.ts</code></td><td class="mono">938L</td><td>محرك التعديلات Cloud-First عبر دوال <code>cloudAddStudent</code>, <code>cloudUpdateStudent</code>, <code>cloudDeleteStudent</code>, <code>cloudRecordAttendance</code>, <code>cloudFinishGroupAttendance</code>, <code>cloudRecordPayment</code>, <code>cloudRecordExamGrade</code>, <code>cloudSendChatMessage</code>, إلخ.</td></tr>
    <tr><td><code>src/services/fcmPushDispatcher.ts</code></td><td class="mono">641L</td><td>بناء حمولة FCM HTTP v1 وإرسال الإشعارات الـ 8 (<code>ATTENDANCE_PRESENT/LATE/ABSENT</code>, <code>EXAM_GRADE</code>, <code>HOMEWORK_STATUS</code>, <code>PAYMENT_RECEIPT</code>, <code>PROFILE_UPDATE</code>, <code>SUPERVISOR_CHAT</code>).</td></tr>
    <tr><td><code>src/services/supabaseBulkMigrationService.ts</code></td><td class="mono">629L</td><td>تحليل ملفات النسخ الاحتياطي (<code>parseBackupFileText</code>) ورفعها جماعياً إلى Supabase (<code>bulkUploadToSupabase</code>) مع تتبع التقدم.</td></tr>
    <tr><td><code>src/architecture/index.ts</code></td><td class="mono">21L</td><td>نقطة تصدير موحدة لكل ملفات المعمارية الستة.</td></tr>
    <tr><td><code>src/architecture/dbSchema.ts</code></td><td class="mono">442L</td><td>ثوابت النظام (<code>CLOCK_DRIFT_MAX_MS</code>, <code>TOMBSTONE_MAX_AGE_MS</code>, <code>EXPIRED_NOTIFICATION_TTL_MS</code>)، دالة Hash (FNV-1a)، تعريفات HLC وWAL وLedger، وطلب التخزين الدائم <code>navigator.storage.persist()</code>.</td></tr>
    <tr><td><code>src/architecture/syncEngine.ts</code></td><td class="mono">762L</td><td>محرك <code>HLCEngine</code>، حارس انجراف الساعة (±5 د)، حارس الـ 90 يوم للـ Zombie Data، مصفوفة منع الصدى (TTL 5 د)، وWAL داخل <code>AimanUnifiedOfflineDB_v3</code> + إرسال مجمع كل 4 ثوانٍ.</td></tr>
    <tr><td><code>src/architecture/parentSyncNotifier.ts</code></td><td class="mono">456L</td><td>إرسال إشعارات أولياء الأمور، طابور أوفلاين (بمعدل إشعار كل 500ms ومدة صلاحية ساعتين TTL)، ومدير توفير البطارية <code>ParentPortalBatteryManager</code>.</td></tr>
    <tr><td><code>src/architecture/scannerHandler.ts</code></td><td class="mono">265L</td><td>معالجة المسح السريع <code>processStudentScan</code> بأقل من 20ms: فحص الساعة → البحث → تحقق الصف → Idempotency → HLC → WAL → صوت → إشعار → بث.</td></tr>
    <tr><td><code>src/architecture/financialLedger.ts</code></td><td class="mono">358L</td><td>دفتر أستاذ مالي غير قابل للتعديل (Append-Only) مع سلسلة checksum، دوال <code>recordLedgerPayment</code>, <code>reverseLedgerPayment</code>, <code>computeStudentLedgerSummary</code>.</td></tr>
    <tr><td><code>src/architecture/emergencyBackup.ts</code></td><td class="mono">245L</td><td>تصدير واستيراد سجلات WAL غير المتزامنة كـ JSON مع فحص Checksum وتقييم خطر مسح المتصفح للتخزين.</td></tr>
  </tbody>
</table>

<h3>4.3 ملفات الأدوات المساعدة (<code>src/utils/</code> — 21 ملف)</h3>
<table>
  <thead>
    <tr><th style="width:31%;">الملف</th><th style="width:9%;">الأسطر</th><th style="width:60%;">الوظيفة وأهم الدوال</th></tr>
  </thead>
  <tbody>
    <tr><td><code>src/utils/storage.ts</code></td><td class="mono">3,634L</td><td>قلب إدارة الحالة المحلية والسحابية: <code>SystemData</code>، <code>DEFAULT_USERS</code>، <code>loadInitialData</code>، دوال الحفظ لكل كيان، التزامن مع Firestore و<code>/api/sync/*</code>، دمج الـ Tombstones، وحالة المزامنة.</td></tr>
    <tr><td><code>src/utils/supabaseClient.ts</code></td><td class="mono">1,558L</td><td>العميل الأساسي لـ Supabase مع <code>resilientSupabaseFetch</code> (يرتد تلقائياً لـ <code>/api/supabase-proxy</code> عند فشل CORS/Network)، قناة البث <code>realtime-center-hub</code>، دالة <code>fetchFullDirectoryFromSupabase</code>، ودفعات الحضور كل 30 ثانية.</td></tr>
    <tr><td><code>src/utils/dualSync.ts</code></td><td class="mono">989L</td><td>محرك التوزيع المزدوج: يرسل كل تعديل/حذف/مسح إلى Supabase + Firestore + RTDB + Server Hub + WAL + Parent Notifier بالتوازي.</td></tr>
    <tr><td><code>src/utils/firebaseRealtime.ts</code></td><td class="mono">574L</td><td>البث والاشتراك عبر Firebase Realtime Database (<code>live_events/*</code> و<code>*_live/*</code> و<code>deleted_records/*</code>).</td></tr>
    <tr><td><code>src/utils/helpers.ts</code></td><td class="mono">549L</td><td>الأسعار الافتراضية، دوال التاريخ/الوقت العربي، <code>isStudentPaid</code>، <code>getPairedAlternateDateKey</code>، تنظيف أرقام الهواتف، وفتح واتساب.</td></tr>
    <tr><td><code>src/utils/excel.ts</code></td><td class="mono">369L</td><td>تصدير واستيراد ملفات Excel (الطلاب، المديونيات، الدرجات، سجل الحضور الكامل).</td></tr>
    <tr><td><code>src/utils/firebase.ts</code></td><td class="mono">367L</td><td>تهيئة Firebase App/Auth/Firestore (<code>memoryLocalCache</code>)، Anonymous Auth، وحارس الكوتا <code>isFirestoreQuotaError</code>/<code>markFirestoreQuotaExceeded</code>.</td></tr>
    <tr><td><code>src/utils/search.ts</code></td><td class="mono">347L</td><td>تطبيع النص العربي (الهمزات، التاء المربوطة، التشكيل) وفهرس بحث وترتيب سريع <code>IndexedStudentSearch</code>.</td></tr>
    <tr><td><code>src/utils/deviceClient.ts</code></td><td class="mono">340L</td><td>هوية الجهاز الدائمة (<code>app_persistent_device_id</code>) واستهلاك APIs الأجهزة المستقلة + SSE الخاص بكل جهاز.</td></tr>
    <tr><td><code>src/utils/compression.ts</code></td><td class="mono">334L</td><td>تصغير دلالي للمفاتيح (<code>compactSystemPayload</code>) + ضغط GZIP عبر <code>CompressionStream</code> لتحقيق تقليص 94%-97% في حجم اللقطات.</td></tr>
    <tr><td><code>src/utils/print.ts</code></td><td class="mono">293L</td><td>توليد HTML قابل للطباعة (<code>generatePrintableHtml</code>, <code>printElement</code>, <code>downloadPrintableHtml</code>).</td></tr>
    <tr><td><code>src/utils/attendanceCompensation.ts</code></td><td class="mono">280L</td><td>منطق تعويض الحصص المتبادلة بين الأيام وحساب حالة الطالب في الحصة السابقة.</td></tr>
    <tr><td><code>src/utils/smartSyncBatcher.ts</code></td><td class="mono">272L</td><td>طابور تجميع عمليات (كل 100 عملية أو 3 دقائق) لإرسال <code>writeBatch</code> إلى Firestore.</td></tr>
    <tr><td><code>src/utils/aiClient.ts</code></td><td class="mono">254L</td><td>عميل الواجهة الأمامية لـ <code>/api/ai/*</code> مع <code>AbortController</code> timeout وFallback محلي متطابق.</td></tr>
    <tr><td><code>src/utils/firestoreScalability.ts</code></td><td class="mono">227L</td><td>تقسيم الحمولات الكبيرة إلى Chunks وعمليات <code>writeBatch</code> وحذف المجموعات على دفعات.</td></tr>
    <tr><td><code>src/utils/liveEventStream.ts</code></td><td class="mono">190L</td><td>بث أحداث حضور خفيفة (~60 بايت) إلى مستند <code>live_events/today</code> + <code>BroadcastChannel</code> بفاصل حد أدنى 2 ثانية.</td></tr>
    <tr><td><code>src/utils/indexedDB.ts</code></td><td class="mono">164L</td><td>محرك IndexedDB قديم (<code>AimanCenterDB_v1</code>) لتخزين <code>pending_operations</code> و<code>system_snapshot</code>.</td></tr>
    <tr><td><code>src/utils/scannerUtils.ts</code></td><td class="mono">161L</td><td>تطبيع الباركود وأرقام الهواتف ومطابقة الطالب (<code>findStudentByScannedCode</code>).</td></tr>
    <tr><td><code>src/utils/audio.ts</code></td><td class="mono">146L</td><td>إصدار صفارات Web Audio (<code>playBeep</code>) ونطق ترحيب عربي عبر Web Speech API (<code>speakArabicGreeting</code>).</td></tr>
    <tr><td><code>src/utils/envConfig.ts</code></td><td class="mono">143L</td><td>تجميع متغيرات البيئة لـ Supabase وFirebase ودعم صيغ <code>NEXT_PUBLIC_*</code> و<code>VITE_*</code> مع قيم Fallback.</td></tr>
    <tr><td><code>src/utils/vcard.ts</code></td><td class="mono">129L</td><td>توليد وتحميل ملفات جهات الاتصال <code>.vcf</code> (vCard) لكل صف دراسي أو تصديرها كـ Excel.</td></tr>
    <tr><td><code>src/utils/barcode128.ts</code></td><td class="mono">93L</td><td>رسم باركود Code-128 بصيغة SVG أو DataURL لطباعة الكروت دون مكتبات خارجية.</td></tr>
  </tbody>
</table>

<!-- ===================== SECTION 5: COMPONENTS & SCRIPTS ===================== -->
<h2 class="page-break"><span class="sec-num">05</span> مكونات الواجهة (33 مكوّن) وسكربتات الصيانة (7 سكربتات)</h2>

<h3>5.1 قائمة مكونات React (<code>src/components/</code>)</h3>
<table>
  <thead>
    <tr><th style="width:32%;">المكوّن</th><th style="width:12%;">الأسطر/الحجم</th><th style="width:56%;">المسؤولية داخل التطبيق</th></tr>
  </thead>
  <tbody>
    <tr><td><code>AttendanceScanner.tsx</code></td><td class="mono">3,405L (167KB)</td><td><strong>أضخم ملف في المشروع!</strong> شاشة مسح الباركود، اختيار الصف/المجموعة/الحصة، تسجيل الحضور والتأخير، التعويض، إنهاء المجموعة واعتماد الغياب الجماعي، وإطلاق الإشعارات.</td></tr>
    <tr><td><code>MultiDeviceSyncModal.tsx</code></td><td class="mono">1,430L (74KB)</td><td>لوحة تشخيص ومزامنة الأجهزة المتعددة، فحص Latency (Ping/Pong)، إدارة الترحيل لـ Supabase، ومقارنة الحالات.</td></tr>
    <tr><td><code>DailyAttendanceReport.tsx</code></td><td class="mono">1,316L (68KB)</td><td>تقرير الحضور اليومي والتاريخي، تعديل/حذف حالات الطلاب، عرض المعوضين، وروابط الطباعة والتصدير.</td></tr>
    <tr><td><code>HomeworkTrackerTab.tsx</code></td><td class="mono">952L (43KB)</td><td>تبويب متابعة الواجبات اليومية (كامل / ناقص / لم يسلم) مع تحديث فوري وإشعارات.</td></tr>
    <tr><td><code>FinancialsTab.tsx</code></td><td class="mono">911L (44KB)</td><td>لوحة الإيرادات الشهرية، إحصائيات السداد حسب الصف، الفلاتر، وتفاصيل التحصيل.</td></tr>
    <tr><td><code>StudentExamsHistoryModal.tsx</code></td><td class="mono">883L (39KB)</td><td>أرشيف جميع امتحانات الطالب التفصيلي مع متوسط الدرجات وتطور الأداء.</td></tr>
    <tr><td><code>SmartStudentNotificationGenerator.tsx</code></td><td class="mono">780L (33KB)</td><td>مولّد الإشعارات والتحليلات الذكية المدعوم بـ Gemini AI عبر <code>aiClient.ts</code>.</td></tr>
    <tr><td><code>UnpaidDefaultersModal.tsx</code></td><td class="mono">721L (37KB)</td><td>قائمة المتأخرين عن السداد مع إمكانية التذكير الفوري والتصدير إلى Excel.</td></tr>
    <tr><td><code>DeviceApiIntegrationView.tsx</code></td><td class="mono">666L (29KB)</td><td>شاشة إدارة أجهزة البوابات المستقلة (دخول/خروج)، عرض السجلات الحية، وتحديث اسم/موقع الجهاز.</td></tr>
    <tr><td><code>EarlyWarningTab.tsx</code></td><td class="mono">640L (31KB)</td><td>نظام الإنذار المبكر لفرز الطلاب حسب الغياب المتكرر أو انخفاض الدرجات أو عدم السداد.</td></tr>
    <tr><td><code>PrintPDFModal.tsx</code></td><td class="mono">638L (30KB)</td><td>معاينة وطباعة تقارير PDF منفصلة لكل صف دراسي (حضور، درجات، مديونيات).</td></tr>
    <tr><td><code>PendingWhatsAppOutboxModal.tsx</code></td><td class="mono">637L (28KB)</td><td>صندوق انتظار رسائل الواتساب لإرسالها يدوياً أو جماعياً ومتابعة حالة الإرسال.</td></tr>
    <tr><td><code>WhatsAppDirectTab.tsx</code></td><td class="mono">624L (30KB)</td><td>إرسال رسائل واتساب مباشرة لأولياء الأمور مع قوالب جاهزة وروابط المجموعات.</td></tr>
    <tr><td><code>BulkHomeworkModal.tsx</code></td><td class="mono">615L (27KB)</td><td>رصد حالة الواجب جماعياً لمجموعة أو صف كامل دفعة واحدة.</td></tr>
    <tr><td><code>StudentFinancialLedgerModal.tsx</code></td><td class="mono">581L (30KB)</td><td>كشف الحساب المالي الكامل للطالب (مدفوعات الشهور، كارت الباركود، الخصومات، التعديل والحذف).</td></tr>
    <tr><td><code>ManageStudentsTab.tsx</code></td><td class="mono">576L (27KB)</td><td>البحث عن الطلاب، تعديل بياناتهم/مواعيدهم/رسومهم المخصصة، وحذفهم (مع Tombstone).</td></tr>
    <tr><td><code>PlatformMessagingTab.tsx</code></td><td class="mono">573L (27KB)</td><td>مركز الرسائل الداخلية على المنصة وإدارة المحادثات مع أولياء الأمور.</td></tr>
    <tr><td><code>CertificatesTab.tsx</code></td><td class="mono">495L (24KB)</td><td>توليد وطباعة شهادات تفوق وتقدير تلقائية للطلاب المتفوقين مع مؤثرات بصرية.</td></tr>
    <tr><td><code>PayExpensesTab.tsx</code></td><td class="mono">487L (22KB)</td><td>تسجيل سداد الاشتراكات الشهرية ورسوم الكروت وإصدار الإيصالات.</td></tr>
    <tr><td><code>UsersTab.tsx</code></td><td class="mono">414L (18KB)</td><td>إدارة حسابات المشرفين والسكرتارية ومصفوفة الصلاحيات الـ 12.</td></tr>
    <tr><td><code>EditGradeModal.tsx</code></td><td class="mono">411L (17KB)</td><td>تعديل درجة امتحان مسجلة لطالب وإعادة حساب النسبة المئوية.</td></tr>
    <tr><td><code>SettingsTab.tsx</code></td><td class="mono">392L (18KB)</td><td>تسعير الصفوف الدراسية، النسخ الاحتياطي/الاستعادة JSON، إعدادات الصوت، ومفاتيح الواتساب.</td></tr>
    <tr><td><code>CumulativeGradesReport.tsx</code></td><td class="mono">376L (18KB)</td><td>التقرير التراكمي للدرجات عبر جميع التقييمات والامتحانات.</td></tr>
    <tr><td><code>ExamGradesTab.tsx</code></td><td class="mono">360L (15KB)</td><td>رصد درجات الامتحانات الجديدة فردياً أو بالتتابع السريع بالباركود.</td></tr>
    <tr><td><code>AddStudentTab.tsx</code></td><td class="mono">359L (17KB)</td><td>إضافة طالب جديد مع توليد/إدخال الباركود ورسوم استخراج الكارت الاختيارية.</td></tr>
    <tr><td><code>Navbar.tsx</code></td><td class="mono">345L (16KB)</td><td>الشريط العلوي: تبديل الثيم، حالة المزامنة، أزرار الكروت والمزامنة، وفتح/إغلاق القائمة الجانبية.</td></tr>
    <tr><td><code>CameraScannerModal.tsx</code></td><td class="mono">303L (11KB)</td><td>مسح الباركود/QR عبر كاميرا الجهاز (يطلب صلاحية <code>camera</code>).</td></tr>
    <tr><td><code>Sidebar.tsx</code></td><td class="mono">301L (13KB)</td><td>القائمة الجانبية للتنقل بين التبويبات الـ 17 حسب صلاحيات المستخدم الحالي.</td></tr>
    <tr><td><code>ExcelIntegrationTab.tsx</code></td><td class="mono">271L (12KB)</td><td>استيراد الطلاب وتصدير ملفات Excel وملفات vCard لجهات الاتصال.</td></tr>
    <tr><td><code>PrintCardsModal.tsx</code></td><td class="mono">266L (12KB)</td><td>تصميم وطباعة كروت الطلاب (باركود Code-128 + QR + بيانات الصف).</td></tr>
    <tr><td><code>EditPaymentModal.tsx</code></td><td class="mono">236L (10KB)</td><td>تعديل مبلغ أو شهر أو ملاحظات دفعة مالية مسجلة.</td></tr>
    <tr><td><code>StudentSearchBox.tsx</code></td><td class="mono">197L (8KB)</td><td>مربع بحث ذكي فوري يعتمد على <code>IndexedStudentSearch</code> لتطبيع النص العربي.</td></tr>
    <tr><td><code>AuthOverlay.tsx</code></td><td class="mono">167L (8KB)</td><td>شاشة تسجيل الدخول (تتحقق محلياً من <code>usersList</code> وتحفظ الجلسة في <code>sessionStorage</code>).</td></tr>
  </tbody>
</table>

<h3>5.2 سكربتات الصيانة والترحيل والاختبار (<code>scripts/</code>)</h3>
<table>
  <thead>
    <tr><th style="width:36%;">السكربت</th><th style="width:10%;">الأسطر</th><th style="width:54%;">الاستخدام</th></tr>
  </thead>
  <tbody>
    <tr><td><code>scripts/migrateToSupabase.cjs</code></td><td class="mono">210L</td><td>ترحيل بيانات النسخة الاحتياطية مباشرة إلى جداول Supabase باستخدام <code>SUPABASE_SERVICE_KEY</code> أو anon key.</td></tr>
    <tr><td><code>scripts/pushCleanStateToFirestore.cjs</code></td><td class="mono">44L</td><td>رفع حالة نظيفة مضغوطة إلى مستند <code>system_state/main_center_data</code> في Firestore.</td></tr>
    <tr><td><code>scripts/rebuildAuthenticExams.cjs</code></td><td class="mono">165L</td><td>إعادة بناء ودمج سجلات الامتحانات الأصلية وإزالة المكررات.</td></tr>
    <tr><td><code>scripts/restoreFullAuthenticAttendance.cjs</code></td><td class="mono">138L</td><td>استعادة سجل الحضور التاريخي الكامل من النسخ الأصلية.</td></tr>
    <tr><td><code>scripts/wipeAttendanceAndPoints.cjs</code></td><td class="mono">69L</td><td>تصفير النقاط/الحضور (أداة خطيرة — لا تُشغل على الإنتاج دون نسخة احتياطية!).</td></tr>
    <tr><td><code>scripts/testRemovalFeature.ts</code></td><td class="mono">78L</td><td>اختبار ميزة حذف الطلاب/المدفوعات والتحقق من عدم عودتها (Tombstones).</td></tr>
    <tr><td><code>scripts/testSystemSuite.ts</code></td><td class="mono">243L</td><td>مجموعة اختبارات سريعة للتحقق من وظائف النظام الأساسية.</td></tr>
  </tbody>
</table>

<!-- ===================== SECTION 6: DATABASE SCHEMAS ===================== -->
<h2 class="page-break"><span class="sec-num">06</span> قواعد البيانات والجداول والتخزين المحلي</h2>

<h3>6.1 جداول Supabase PostgreSQL (<code>supabase_schema.sql</code>)</h3>
<p>جميع الجداول السبع مفعّل عليها <code>REPLICA IDENTITY FULL</code> (لإرسال الصف القديم <code>oldRow</code> كاملاً عند <code>DELETE/UPDATE</code>)،
ومضافة إلى <code>publication supabase_realtime</code>، ومفعّل عليها RLS بسياسة مفتوحة <code>using (true) with check (true)</code>.</p>

<table>
  <thead>
    <tr><th style="width:20%;">الجدول</th><th style="width:37%;">الأعمدة الرئيسية والقيود</th><th style="width:20%;">الفهارس (Indexes)</th><th style="width:23%;">ملاحظات استخدام</th></tr>
  </thead>
  <tbody>
    <tr><td><code>public.students</code></td><td><code>id</code> (uuid PK), <code>barcode</code> (unique), <code>name</code>, <code>phone</code>, <code>parent_phone</code>, <code>grade</code>, <code>group_days</code>, <code>group_time</code>, <code>monthly_fee</code>, <code>discount</code>, <code>notes</code>, <code>is_active</code>, <code>created_at</code>, <code>updated_at</code></td><td>barcode, parent_phone, grade</td><td>Trigger تلقائي لتحديث <code>updated_at</code>.</td></tr>
    <tr><td><code>public.attendance_logs</code></td><td><code>id</code> (uuid PK), <code>student_id</code> (FK cascade), <code>barcode</code>, <code>student_name</code>, <code>date_key</code>, <code>time_recorded</code>, <code>status</code> CHECK(<code>'حضور','تأخير','غياب'</code>), <code>session_slot_id</code>, <code>scanned_by</code></td><td>barcode, student_id, date_key, created_at desc</td><td>قيد فريد: <code>(student_id, date_key)</code>.</td></tr>
    <tr><td><code>public.payments</code></td><td><code>id</code> (uuid PK), <code>student_id</code> (FK cascade), <code>month_key</code>, <code>amount_paid</code>, <code>required_amount</code>, <code>discount</code>, <code>status</code> CHECK(<code>'paid','partial','unpaid','exempt'</code>), <code>payment_date</code>, <code>received_by</code>, <code>notes</code></td><td>student_id, month_key, status</td><td>قيد فريد: <code>(student_id, month_key)</code>. كروت الباركود تخزن بـ <code>card_YYYY-MM</code>.</td></tr>
    <tr><td><code>public.homework</code></td><td><code>id</code> (uuid PK), <code>student_id</code> (FK cascade), <code>date_key</code>, <code>title</code>, <code>status</code> CHECK(<code>'done','incomplete','not_done','exempt'</code>), <code>score</code>, <code>max_score</code>, <code>notes</code></td><td>student_id, date_key</td><td><strong>مهم:</strong> يُستخدم أيضاً لتخزين <u>درجات الامتحانات</u>!</td></tr>
    <tr><td><code>public.chat_messages</code></td><td><code>id</code> (uuid PK), <code>student_id</code> (FK cascade), <code>sender_role</code> CHECK(<code>'admin','assistant','parent'</code>), <code>sender_name</code>, <code>message</code>, <code>is_read</code></td><td>(student_id, created_at asc)</td><td><strong>يوجد تعارض أسماء أعمدة</strong> في <code>cloudSendChatMessage</code>!</td></tr>
    <tr><td><code>public.system_configs</code></td><td><code>id</code> (text PK), <code>config_value</code> (jsonb), <code>updated_at</code>, <code>updated_by</code></td><td>PK فقط</td><td>يخزن <code>group_prices</code> و<code>users</code>. معطل افتراضياً بـ <code>isSystemConfigsAvailable=false</code>.</td></tr>
    <tr><td><code>public.parent_accounts</code></td><td><code>id</code> (uuid PK), <code>parent_phone</code> (unique), <code>parent_name</code>, <code>student_barcodes</code> (text[]), <code>is_active</code></td><td>parent_phone</td><td>لبوابة أولياء الأمور وربط عدة أبناء بهاتف واحد.</td></tr>
  </tbody>
</table>

<div class="two-col">
  <div class="col">
    <h3>6.2 مجموعات Firebase Firestore</h3>
    <table>
      <thead><tr><th>المجموعة / المسار</th><th>المحتوى</th></tr></thead>
      <tbody>
        <tr><td><code>system_state/main_center_data</code></td><td>اللقطة الكاملة مضغوطة بـ GZIP داخل <code>_compressedPayload</code>.</td></tr>
        <tr><td><code>students/{barcode}</code></td><td>ملف كل طالب منفصلاً عند التزامن المزدوج.</td></tr>
        <tr><td><code>attendance_records/{date}_{barcode}</code></td><td>حالة الحضور اليومية (لاحظ تعارض الـ ID مع WAL!).</td></tr>
        <tr><td><code>payment_records/{month}_{barcode}</code></td><td>سجلات المدفوعات الشهرية.</td></tr>
        <tr><td><code>exam_records/{date}_{barcode}</code></td><td>سجلات الامتحانات المرصودة عبر <code>dualSyncExamGrade</code>.</td></tr>
        <tr><td><code>live_events/today</code></td><td>آخر حدث حضور (~60 بايت) لتقليل استهلاك الحصة.</td></tr>
        <tr><td><code>platform_messages/{id}</code></td><td>رسائل المنصة (مذكور في <code>firestore.rules</code>).</td></tr>
        <tr><td><code>batch_operations/{id}</code></td><td>مخصص لحزم العمليات المجمعة (غير مفعّل فعلياً في <code>smartSyncBatcher</code>).</td></tr>
      </tbody>
    </table>
  </div>
  <div class="col">
    <h3>6.3 Firebase RTDB &amp; IndexedDB</h3>
    <table>
      <thead><tr><th>المسار / المخزن</th><th>المحتوى</th></tr></thead>
      <tbody>
        <tr><td>RTDB: <code>live_events/latest_*</code></td><td>آخر مسح/دفعة/مجموعة/حالة/حذف.</td></tr>
        <tr><td>RTDB: <code>live_events/deletion_stream</code></td><td>تيار متتابع لعمليات الحذف (<code>onChildAdded</code>).</td></tr>
        <tr><td>RTDB: <code>students_live/{barcode}</code></td><td>عقد الطلاب النشطين للرصد بـ <code>onChildRemoved</code>.</td></tr>
        <tr><td>RTDB: <code>payments_live/{m}_{b}</code></td><td>عقد المدفوعات الحية.</td></tr>
        <tr><td>RTDB: <code>attendance_live/{d}_{b}</code></td><td>عقد الحضور الحية.</td></tr>
        <tr><td>IDB #1: <code>AimanCenterDB_v1</code></td><td>مخازن قديمة: <code>pending_operations</code>, <code>system_snapshot</code>.</td></tr>
        <tr><td>IDB #2: <code>AimanUnifiedOfflineDB_v3</code></td><td>المعمارية الجديدة: WAL, tombstones, attendance, ledger, queue, backups.</td></tr>
      </tbody>
    </table>
  </div>
</div>

<h3>6.4 مفاتيح <code>localStorage</code> و<code>sessionStorage</code> الرئيسية</h3>
<p class="small-text">
  <strong>sessionStorage:</strong> <code>center_current_user</code> (يُحذف عمداً من localStorage لفرض إعادة الدخول عند إغلاق التبويب)، <code>aiman_session_id</code>.<br/>
  <strong>localStorage:</strong> <code>center_data_v2</code>، <code>center_pending_sync_v2</code>، <code>center_last_sync_time</code>، <code>app_theme</code>،
  <code>center_firestore_quota_until</code>، <code>firebase_anonymous_auth_disabled</code>، <code>aiman_smart_batch_queue_v1</code>،
  <code>aiman_immutable_financial_ledger_v3</code>، <code>aiman_parent_offline_notifications_v3</code>، <code>aiman_emergency_wal_archive_snapshot</code>،
  <code>aiman_last_successful_sync_v3</code>، <code>app_persistent_device_id</code>، <code>app_persistent_device_name</code>، <code>app_persistent_device_location</code>،
  <code>aiman_device_client_id_v3</code>، <code>aiman_device_id</code>.
</p>

<!-- ===================== SECTION 7: SERVER API ENDPOINTS ===================== -->
<h2 class="page-break"><span class="sec-num">07</span> توثيق نقاط النهاية في الخادم (<code>server.ts</code> APIs)</h2>

<p>جميع مسارات <code>/api/*</code> تحمل ترويسات صارمة لمنع الكاش (<code>Cache-Control: no-store, no-cache, must-revalidate</code>) وتُعزل بمعرّفات
<code>X-Request-ID</code> و<code>X-Session-ID</code> و<code>X-Device-ID</code> مع CORS مفتوح (<code>*</code>).</p>

<table>
  <thead>
    <tr><th style="width:9%;">الطريقة</th><th style="width:31%;">المسار (Endpoint)</th><th style="width:60%;">الوظيفة، المدخلات، والمخرجات</th></tr>
  </thead>
  <tbody>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/health</code></td><td>فحص صحة الخادم (<code>status, uptime, timestamp</code>).</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/time</code></td><td>إرجاع وقت الخادم (<code>serverTime</code>) لفحص انجراف الساعة (Clock Drift Guard ±5m).</td></tr>
    <tr><td><span class="badge b-all">ALL</span></td><td><code>/api/supabase-proxy/*</code></td><td>بروكسي إعادة توجيه طلبات REST/Auth لـ Supabase لتجاوز قيود CORS داخل iframes المحجوبة؛ يضيف <code>apikey</code> و<code>Authorization</code> افتراضياً.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/ping</code></td><td>تشخيص محور التزامن: عدد اتصالات SSE الموحدة والمستقلة، الأجهزة المسجلة، وعدد الطلاب في الكاش.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/events</code><br/><code>/api/sync/unified/events</code></td><td>تيار Server-Sent Events (SSE) للموقع الموحد مع نبضة <code>: ping</code> كل 15 ثانية.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/state</code> / <code>data</code> / <code>unified/state</code></td><td>جلب <code>cachedServerState</code> الكاملة الحالية مع <code>updatedAt</code>.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/students</code></td><td>جلب قائمة الطلاب فقط من كاش الخادم.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/attendance</code></td><td>جلب <code>attendanceToday</code> و<code>attendanceHistory</code> و<code>scanLogTimes</code>.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/push</code><br/><code>/api/sync/unified/push</code></td><td>دمج ذكي للحالة الواردة مع <code>cachedServerState</code> (بدون مسح الحضور أو الدفعات أو الدرجات)، تطبيق الـ Tombstones، الحفظ على <code>data/center_live_state.json</code>، بث SSE، ونسخ غير متزامن لـ Firestore.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/live-scan</code></td><td>تسجيل مسح ذري فائق السرعة في الذاكرة + زيادة عداد الحضور + بث delta <code>live_scan</code> عبر SSE + حفظ مؤجل (debounced 800ms) على القرص.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/delete-student</code></td><td>حذف طالب من كاش الخادم وإضافته لـ <code>deletedBarcodes</code> وبث حدث <code>record_deleted</code>.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/restore-tombstone</code></td><td>إزالة باركود من <code>deletedBarcodes</code> عند إعادة تسجيل طالب سابق.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/delete-payment</code></td><td>حذف دفعة مالية من الكاش وتسجيل المفتاح <code>\${month}_\${barcode}</code> في <code>deletedPaymentKeys</code> وبث الحذف.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/delete-attendance</code></td><td>حذف حضور طالب لتاريخ معين وتسجيله في <code>deletedAttendanceKeys</code> وبث الحذف.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/sync/quota</code></td><td>الاستعلام عن حالة حارس كوتا Firestore على الخادم.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/sync/quota/report</code></td><td>إبلاغ الخادم ببلوغ كوتا Firestore لإيقاف النسخ الاحتياطي لمدة ساعة.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/backup/download</code><br/><code>/api/sync/backup</code></td><td>تنزيل مباشر لملف <code>center_backup_YYYY-MM-DD.json</code> كمرفق HTTP.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/entry-exit/logs</code></td><td>عرض السجل المجمع لكل أجهزة الدخول والخروج مع فلاتر (<code>deviceId, type, dateKey, barcode, limit</code>).</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/notifications/parent-push</code></td><td>بث حدث <code>parent_notification</code> لمشتركي SSE الموحدين (لا يرسل Push خارجي فعلي).</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/notifications/fcm-dispatch</code></td><td><strong>محاكاة فقط:</strong> يحفظ حمولة FCM في مصفوفة بالذاكرة (آخر 300 سجل) ويبثها عبر SSE دون إرسالها لخوادم Google FCM!</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/notifications/fcm-logs</code></td><td>جلب سجل آخر 200 إشعار FCM من الذاكرة مع فلتر اختياري بـ <code>barcode</code>.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/devices/:deviceId/scan</code><br/><code>/api/entry-exit/scan</code></td><td>تسجيل حركة (<code>دخول</code>/<code>خروج</code>) لجهاز مستقل في ملفه المعزول + السجل العام + ربط اختياري بالحضور الموحد إذا كانت دخول.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/devices/:deviceId/logs</code></td><td>جلب سجلات جهاز محدد (بحد أقصى آخر 1,000 حركة).</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/devices/:deviceId/events</code></td><td>تيار SSE معزول خاص بهذا الجهاز فقط (<code>scope: "device"</code>).</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/devices/:deviceId/config</code></td><td>تحديث اسم وموقع الجهاز في <code>device_registry.json</code>.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/devices/:deviceId/info</code></td><td>جلب معلومات وحالة الجهاز وعدد حركاته.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/devices</code></td><td>قائمة كل الأجهزة المسجلة (يعتبر <code>online</code> إذا نشط خلال آخر 60 ثانية).</td></tr>
    <tr><td><span class="badge b-del">DELETE</span></td><td><code>/api/devices/:deviceId/logs</code></td><td>مسح سجل جهاز معين لبدء جلسة جديدة.</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/ai/health</code></td><td>حالة Gemini API: هل المفتاح موجود، الطلبات الجارية/المنتظرة، وحصة RPM المتبقية.</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/ai/analyze-student</code></td><td>تشخيص أداء طالب بتنسيق JSON منظم عبر Gemini (أو Fallback تلقائي عند غياب المفتاح أو الفشل).</td></tr>
    <tr><td><span class="badge b-post">POST</span></td><td><code>/api/ai/smart-notification</code></td><td>صياغة رسالة واتساب تربوية مخصصة لولي الأمر بتنسيق JSON عبر Gemini (مع Fallback).</td></tr>
    <tr><td><span class="badge b-get">GET</span></td><td><code>/api/docs/handover-pdf</code></td><td><strong>أُضيف مع هذا التوثيق:</strong> تنزيل مباشر لهذا الدليل الهندسي بصيغة PDF.</td></tr>
  </tbody>
</table>

<!-- ===================== SECTION 8: CORE FUNCTIONS DEEP DIVE ===================== -->
<h2 class="page-break"><span class="sec-num">08</span> شرح تفصيلي للدوال الأساسية وكيف تعمل</h2>

<h3>8.1 طبقة البيانات والاتصال المرن (<code>supabaseClient.ts</code> &amp; <code>storage.ts</code>)</h3>
<div class="func-box">
  <div class="func-title">resilientSupabaseFetch(input, init) — src/utils/supabaseClient.ts:64</div>
  <div class="func-desc">غلاف حول <code>fetch</code> يلتقط أخطاء الشبكة و<code>TypeError: Failed to fetch</code> (الشائعة داخل preview iframes)، ويحوّل الطلب تلقائياً إلى <code>/api/supabase-proxy\${pathname}\${search}</code> على نفس النطاق لتفادي حظر CORS.</div>
</div>
<div class="func-box">
  <div class="func-title">fetchFullDirectoryFromSupabase() — src/utils/supabaseClient.ts:1262</div>
  <div class="func-desc">يسحب الدليل الكامل على صفحات (Pagination بحجم 1000 صف): الطلاب → سجلات الحضور (حتى 40,000 سجل مع تجاهل التواريخ المستقبلية) → الواجبات والامتحانات من جدول <code>homework</code> (حتى 60,000 صف). يقوم بتوحيد أسماء التقييمات (<code>الأول/الثاني/الثالث</code>) ويفضّل الإدخال المباشر للمعلمة على صفوف النسخ الاحتياطي (التي تحتوي <code>"النسخة الاحتياطية"</code>).</div>
</div>
<div class="func-box">
  <div class="func-title">ensureStudentsInSupabaseBulk(items) — src/utils/supabaseClient.ts:676</div>
  <div class="func-desc">يتحقق من وجود معرفات الطلاب في <code>barcodeToIdCache</code> أولاً، ثم يجلب الناقص باستعلام <code>.in("barcode", uncached)</code> واحد، وأي طالب غير موجود يُنشأ دفعة واحدة عبر <code>upsert</code> لتفادي فشل Foreign Keys دون حلقات <code>await</code> متسلسلة.</div>
</div>
<div class="func-box">
  <div class="func-title">compactSystemPayload(data) / compressData(data) — src/utils/compression.ts:186 &amp; 233</div>
  <div class="func-desc">يختصر أسماء مفاتيح الطلاب والمدفوعات إلى أحرف قصيرة (<code>barcode→b, name→n, groupGrade→g</code>) وحالات الحضور إلى أرقام (<code>1..4</code>)، ثم يضغط JSON بـ <code>CompressionStream("gzip")</code> ويُرجع سلسلة مسبوقة بـ <code>GZIP:</code> (أو <code>RAW:</code> كبديل). <em>(انتبه لخلل <code>homeworkLogs</code> المذكور في القسم 09).</em></div>
</div>

<h3>8.2 طبقة التعديلات والمزامنة المزدوجة (<code>supabaseMutationService.ts</code> &amp; <code>dualSync.ts</code>)</h3>
<div class="func-box">
  <div class="func-title">cloudAddStudent / cloudUpdateStudent / cloudDeleteStudent — supabaseMutationService.ts</div>
  <div class="func-desc">تنفذ عمليات CRUD مباشرة ضد Supabase وترمي خطأ إذا فشل الطلب. عند الحذف تقوم بحذف الجداول التابعة أولاً (<code>attendance_logs, payments, homework, chat_messages</code>) ثم صف الطالب. عند إضافة طالب برسوم كارت <code>cardFee &gt; 0</code> تسجل دفعة منفصلة بمفتاح <code>card_YYYY-MM</code>.</div>
</div>
<div class="func-box">
  <div class="func-title">cloudFinishGroupAttendance(...) — supabaseMutationService.ts:314</div>
  <div class="func-desc">توحّد قوائم الغائبين والمتأخرين والحاضرين، تستدعي <code>ensureStudentsInSupabaseBulk</code>، تقسم الإدراج في كتل من 500 صف بالتوازي عبر <code>Promise.all</code>، ثم تطلق إشعارات FCM في الخلفية عبر <code>setTimeout(..., 0)</code> لعدم تجميد الواجهة.</div>
</div>
<div class="func-box">
  <div class="func-title">dualSyncLiveScan / dualSyncPayment* / dualSyncStudent* / dualSyncExamGrade — dualSync.ts</div>
  <div class="func-desc">تنفذ التوزيع غير المحجوب (<code>runInBackground</code>) إلى جميع القنوات: Supabase Broadcast + Firebase RTDB + Supabase Postgres + Server Sync Hub (<code>/api/sync/*</code>) + Firestore Collections + <code>live_events/today</code> + WAL Tombstones عند الحذف + إشعارات أولياء الأمور.</div>
</div>
<div class="func-box">
  <div class="func-title">useGlobalRealtimeSync(props) — src/hooks/useGlobalRealtimeSync.ts:53</div>
  <div class="func-desc">يشترك في قناة <code>db-global-cdc-channel</code> للاستماع لكل أحداث <code>postgres_changes</code> على الجداول: <code>students, attendance_logs, payments, homework, system_configs</code>، مع <code>presence</code> لحساب عدد الأجهزة النشطة و<code>recentEventsDedupMap</code> لمنع الصدى المكرر خلال نافذة 1–2 ثانية.</div>
</div>

<h3>8.3 محرك الحماية والـ Offline-First (<code>src/architecture/*</code>)</h3>
<div class="func-box">
  <div class="func-title">HLCEngine &amp; syncServerClockTime() — src/architecture/syncEngine.ts:149 &amp; 214</div>
  <div class="func-desc">ساعة منطقية هجينة (<code>logicalTime:counter:nodeId</code>) تضمن ترتيباً زمنياً صارماً بين الأجهزة. قبل توليد أي توقيت تتحقق من <code>clockDriftState</code> المقاس مقابل <code>/api/time</code> كل 5 دقائق؛ إذا تجاوز الفرق ±5 دقائق توقف التعديلات لحماية سلامة الترتيب.</div>
</div>
<div class="func-box">
  <div class="func-title">checkZombieDataGuard() &amp; executePullFirstReconciliation() — syncEngine.ts:299 &amp; 329</div>
  <div class="func-desc">إذا ظل الجهاز منقطعاً عن المزامنة أكثر من 90 يوماً (عمر الـ Tombstones)، يمنع رفع التعديلات المحلية (خشية إحياء سجلات محذوفة)، يؤرشف WAL في نسخة طوارئ JSON، يمسح WAL المحلي، ويجبر الجهاز على سحب لقطة سحابية جديدة (Pull-First).</div>
</div>
<div class="func-box">
  <div class="func-title">processStudentScan(input) — src/architecture/scannerHandler.ts:63</div>
  <div class="func-desc">مسار معالجة سريع (<span class="mono">&lt;20ms</span>): فحص انجراف الساعة ← البحث في الذاكرة ← التحقق من مطابقة الصف ← توليد مفتاح Idempotency (<code>hash(barcode, dateKey, sessionSlotId)</code>) ← التحقق في الذاكرة وIndexedDB ← تسجيل في WAL ← تشغيل صفارة الصوت ← بث إشعار ولي الأمر وبث Supabase.</div>
</div>
<div class="func-box">
  <div class="func-title">recordLedgerPayment / reverseLedgerPayment — src/architecture/financialLedger.ts:100 &amp; 216</div>
  <div class="func-desc">نظام قيد إلحاقي فقط (Append-Only) بعملة EGP؛ كل قيد يربط بصمة FNV-1a بسابقه (<code>checksum = hash(prevChecksum, ...)</code>). التراجع يتم بقيد <code>REVERSAL</code> يشير لـ <code>referenceTransactionId</code> دون تعديل الأصل.</div>
</div>
<div class="func-box">
  <div class="func-title">checkStudentCompensationForDate / getStudentPreviousSessionStatus — attendanceCompensation.ts</div>
  <div class="func-desc">يفحص إن كان الطالب قد حضر في اليوم البديل المتبادل (سبت↔أحد، إثنين↔ثلاثاء، أربعاء↔خميس) عبر <code>getPairedAlternateDateKey</code>؛ إذا حضر البديل لا يُحتسب غائباً بل <code>"عوض الحصة" / "معوض"</code>.</div>
</div>

<h3>8.4 محرك الذكاء الاصطناعي والخدمات المساندة</h3>
<div class="func-box">
  <div class="func-title">analyzeStudentPerformance / generateSmartNotification — src/server/geminiService.ts</div>
  <div class="func-desc">يستخدم موديل <code>gemini-3.8-flash</code> مع مخرجات JSON محكومة بـ <code>responseSchema</code>. يحتوي على Semaphore يسمح بـ <strong>3 طلبات متزامنة فقط</strong> و<strong>20 طلب/دقيقة (RPM)</strong>، وإعادة محاولة أسّية (4 محاولات مع Jitter)، وكاش لمدة 5 دقائق. عند غياب <code>GEMINI_API_KEY</code> أو فشل الاتصال يعود تلقائياً لقوالب عربية احتياطية (<code>isFallback: true</code>).</div>
</div>
<div class="func-box">
  <div class="func-title">dispatchFcmPushNotification &amp; 8 Triggers — src/services/fcmPushDispatcher.ts</div>
  <div class="func-desc">يبني حمولة متوافقة مع مواصفات FCM HTTP v1 (Android <code>HIGH</code>، APNs priority <code>10</code>، WebPush urgency <code>high</code>)، يحول كل قيم <code>data</code> إلى نصوص، ويرسلها لـ <code>/api/notifications/fcm-dispatch</code> و<code>Supabase Broadcast</code> و<code>emitParentNotification</code>.</div>
</div>
<div class="func-box">
  <div class="func-title">IndexedStudentSearch &amp; normalizeArabicText — src/utils/search.ts</div>
  <div class="func-desc">يوحّد أشكال الألف (<code>أ إ آ → ا</code>) والياء/الألف المقصورة (<code>ى → ي</code>) والتاء المربوطة (<code>ة → ه</code>) ويزيل التشكيل لتوفير بحث فوري فائق الدقة بالاسم أو الباركود أو الهاتف.</div>
</div>

<!-- ===================== SECTION 9: KNOWN BUGS & SECURITY AUDIT ===================== -->
<h2 class="page-break"><span class="sec-num">09</span> تقرير الأخطاء الحقيقية والمخاطر الأمنية والديون التقنية</h2>

<p>كل مشكلة أدناه <strong>تم رصدها فعلياً ومطابقتها مع الكود المصدري بالملف ورقم السطر</strong> لمساعدة المهندس الجديد على التعامل معها فوراً حسب الأولوية:</p>

<div class="bug-card crit">
  <div class="bug-head"><span class="badge b-crit">حرج #1</span> قواعد أمان قواعد البيانات مفتوحة بالكامل + كلمات مرور نص صريح</div>
  <div class="bug-meta">الملفات: <code>firestore.rules:6-38</code> • <code>supabase_schema.sql:171-204</code> • <code>src/utils/storage.ts:126-151</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> جميع سياسات Firestore تسمح بـ <code>allow read, write, delete: if true</code>، وجميع سياسات RLS في Supabase هي <code>using (true) with check (true)</code>، كما أن حسابات المشرفين الأربعة (<code>alsaied</code>, <code>eman</code>, <code>mahmoud</code>, <code>admin</code>) مخزنة بكلمات مرور نص صريح (Plaintext) داخل الكود المصدري <code>DEFAULT_USERS</code>، وتتم المصادقة في المتصفح فقط (<code>AuthOverlay.tsx</code>).<br/>
    <strong>التأثير:</strong> أي شخص يملك رابط المشروع أو المفتاح العام يستطيع قراءة أو تعديل أو مسح جميع بيانات الطلاب والمدفوعات.<br/>
    <strong>الحل:</strong> تفعيل Supabase Auth أو Firebase Auth حقيقي، تشفير كلمات المرور على الخادم، وتقييد قواعد RLS وFirestore بالمستخدمين المصادق عليهم والأدوار (Admin/Secretary/Parent).
  </div>
</div>

<div class="bug-card crit">
  <div class="bug-head"><span class="badge b-crit">حرج #2</span> تعارض أسماء الأعمدة في إرسال رسائل المحادثة <code>cloudSendChatMessage</code></div>
  <div class="bug-meta">الملفات: <code>src/services/supabaseMutationService.ts:824-838</code> • <code>supabase_schema.sql:100-108</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> المخطط في <code>supabase_schema.sql</code> يعرّف عمود <code>sender_role CHECK ('admin','assistant','parent')</code> وعمود <code>is_read</code>، بينما الدالة <code>cloudSendChatMessage()</code> تحاول إدراج أعمدة غير موجودة: <code>sender_type: "supervisor"</code> و<code>status: "sent"</code>! والأسوأ أنها تطبع الخطأ بـ <code>console.error</code> فقط ولا ترمي استثناء (Swallowed Error).<br/>
    <strong>الحل:</strong> تعديل الإدراج ليطابق المخطط (<code>sender_role: "admin"</code> أو <code>"assistant"</code> وحذف <code>status</code> واستخدام <code>is_read: false</code>) أو تعديل المخطط نفسه.
  </div>
</div>

<div class="bug-card crit">
  <div class="bug-head"><span class="badge b-crit">حرج #3</span> فقدان صامت للعمليات داخل <code>smartSyncBatcher.ts</code> عند إرسال Batch فارغ</div>
  <div class="bug-meta">الملف: <code>src/utils/smartSyncBatcher.ts:215-245</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> الكود ينشئ <code>writeBatch(db)</code> لكن الأسطر التي كانت تضيف العمليات إلى مجموعة <code>batch_operations</code> محذوفة/معلّقة. إذا استُدعيت <code>flushSmartBatchToFirestore()</code> بدون تمرير <code>latestSystemData</code>، فإنها تُنفذ <code>batch.commit()</code> على حزمة <strong>فارغة تماماً</strong> ثم تحذف العمليات من <code>inMemoryQueue</code> وIndexedDB وكأنها رُفعت!<br/>
    <strong>الحل:</strong> إما إرجاع عدم الحذف إذا لم يُكتب أي شيء في الـ batch، أو إعادة توجيه الطابور للكتابة الفعلية في Supabase/Firestore.
  </div>
</div>

<div class="bug-card high">
  <div class="bug-head"><span class="badge b-high">عالي #4</span> تصنيف خاطئ لأخطاء الصلاحيات والمهلة كـ "انتهاء كوتا Firestore"</div>
  <div class="bug-meta">الملف: <code>src/utils/firebase.ts:84-92</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> دالة <code>isFirestoreQuotaError()</code> تعيد <code>true</code> عند حدوث <code>permission-denied</code> أو <code>missing or insufficient permissions</code> أو <code>timeout</code> أو <code>deadline-exceeded</code>، مما يُفعّل <code>markFirestoreQuotaExceeded()</code> ويغلق الكتابة لـ Firestore لمدة <strong>60 دقيقة كاملة</strong> في <code>localStorage</code> بسبب خطأ شبكة عابر أو صلاحية!<br/>
    <strong>الحل:</strong> فصل أخطاء الكوتا (<code>resource-exhausted</code> / <code>429</code>) عن أخطاء الصلاحيات والمهلة، وعرض رسالة واضحة عند <code>permission-denied</code>.
  </div>
</div>

<div class="bug-card high">
  <div class="bug-head"><span class="badge b-high">عالي #5</span> محاكاة فقط لنقطة <code>/api/notifications/fcm-dispatch</code> (لا ترسل Push حقيقي)</div>
  <div class="bug-meta">الملف: <code>server.ts:1292-1403</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> المسار <code>POST /api/notifications/fcm-dispatch</code> يُظهر أنه يرسل إشعارات FCM HTTP v1، لكنه في الواقع يخزن الرسالة داخل مصفوفة في الذاكرة (<code>recentFcmDispatches</code>، بحد 300 سجل) ويبثها عبر SSE فقط دون استدعاء Google FCM API الفعلي.<br/>
    <strong>الحل:</strong> إذا طُلب إشعار حقيقي لتطبيق أولياء الأمور خارج المتصفح، يجب ربطه بـ Service Account رسمي وإرسال طلب فعلي إلى <code>fcm.googleapis.com/v1/...</code> (أو Edge Function في Supabase).
  </div>
</div>

<div class="bug-card high">
  <div class="bug-head"><span class="badge b-high">عالي #6</span> تضارب بين <code>financialLedger.ts</code> (غير قابل للحذف) واستدعاء الحذف الفعلي</div>
  <div class="bug-meta">الملف: <code>src/architecture/financialLedger.ts:216-285</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> التوثيق داخل الملف يؤكد مبدأ <em>"REVERSALS ONLY — Never delete"</em>، ومع ذلك فإن دالة <code>reverseLedgerPayment()</code> تستدعي <code>deletePaymentFromSupabase()</code> التي تنفذ <code>DELETE</code> فعلي على جدول <code>payments</code>! كما أن <code>dualSync.ts</code> يستخدم <code>\${dateKey}_\${barcode}</code> كمستند في <code>attendance_records</code> بينما <code>syncEngine.ts</code> يستخدم hash <code>attendanceKey</code>.<br/>
    <strong>الحل:</strong> توحيد مخطط معرفات المستندات (<code>docId</code>) وتطبيق الحذف المنطقي (<code>status: 'reversed'</code>) إذا كان سجل التدقيق المالي مطلوباً.
  </div>
</div>

<div class="bug-card high">
  <div class="bug-head"><span class="badge b-high">عالي #7</span> تخزين مؤقت على قرص الحاوية (Ephemeral Disk) في <code>server.ts</code></div>
  <div class="bug-meta">الملفات: <code>server.ts:22-27, 200, 210, 219, 896</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> يكتب الخادم ملفات <code>data/center_live_state.json</code> و<code>data/devices/device_registry.json</code> و<code>data/center_entry_exit_logs.json</code> على القرص المحلي. في بيئات الاستضافة السحابية (AI Studio / Cloud Run)، يُمسح القرص عند سكون أو إعادة تشغيل الحاوية.<br/>
    <strong>الحل:</strong> الاعتماد على Supabase كالمصدر الدائم الوحيد لكل البيانات، وتخزين سجلات أجهزة البوابات في جدول Supabase مخصص بدلاً من JSON على القرص.
  </div>
</div>

<div class="bug-card high">
  <div class="bug-head"><span class="badge b-high">عالي #8</span> خطر مضاعفة عدّاد الحضور والغياب (<code>totalAttendanceDays / totalAbsentDays</code>)</div>
  <div class="bug-meta">الملفات: <code>server.ts:993-996</code> • <code>src/hooks/useGlobalRealtimeSync.ts:335-349</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> يتم زيادة عدادات الحضور/الغياب بشكل مستقل داخل <code>server.ts</code> عند <code>/api/sync/live-scan</code> وداخل <code>useGlobalRealtimeSync</code> عند وصول حدث CDC <code>INSERT</code>، بالإضافة للحالة المحلية — مما قد يضاعف الرقم إذا أُعيد بث الحدث أو تم التحديث.<br/>
    <strong>الحل:</strong> حساب الإجماليات بشكل حتمي (Deterministic) من خريطة <code>attendanceHistory</code> أو استعلام <code>COUNT(*)</code> من Supabase بدلاً من عدادات متزايدة غير محمية.
  </div>
</div>

<div class="bug-card med">
  <div class="bug-head"><span class="badge b-med">متوسط #9</span> فقدان <code>homeworkLogs</code> عند الضغط في <code>compression.ts</code></div>
  <div class="bug-meta">الملفات: <code>src/utils/compression.ts:53, 79</code> • <code>src/types.ts:60</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> في <code>src/types.ts</code> نوع <code>homeworkLogs</code> هو <code>Record&lt;string, "كامل" | "ناقص" | "لم يسلم"&gt;</code> (كائن)، لكن <code>compactStudent()</code> و<code>hydrateStudent()</code> يفحصان <code>Array.isArray(s.homeworkLogs)</code>، فتُفقد البيانات إذا كانت كائناً! أيضاً <code>STATUS_TO_CODE</code> يغطي 4 حالات فقط ولا يشمل <code>"عوض الحصة" / "معوض"</code>.
  </div>
</div>

<div class="bug-card med">
  <div class="bug-head"><span class="badge b-med">متوسط #10</span> قيم ثابتة (Hardcoded) لمواعيد الحصص والخصم</div>
  <div class="bug-meta">الملف: <code>src/services/supabaseMutationService.ts:60, 62, 231, 411</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> الدوال <code>cloudAddStudent</code> و<code>cloudBulkImportStudents</code> تضع <code>group_time: "04:00 م"</code> ثابتة، و<code>cloudUpdateStudent</code> لا تحدّث <code>group_time</code> أصلاً! و<code>cloudFinishGroupAttendance</code> ترسل وقت التأخير <code>"04:30 م"</code> ثابتاً في الإشعار، و<code>cloudAddStudent</code> تحول أي <code>discountReason</code> إلى رقم سحري <code>discount: 10</code>.
  </div>
</div>

<div class="bug-card med">
  <div class="bug-head"><span class="badge b-med">متوسط #11</span> تخزين درجات الامتحانات داخل جدول <code>homework</code></div>
  <div class="bug-meta">الملفات: <code>src/utils/supabaseClient.ts:976, 1371-1443</code> • <code>src/services/supabaseMutationService.ts:686</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> لا يوجد جدول <code>exams</code> في Supabase؛ تُحفظ الامتحانات داخل <code>public.homework</code> ويُميّز بين الامتحانات عبر فحص كلمات نصية في <code>title</code> و<code>notes</code> (<code>"الأول"</code>، <code>"الثاني"</code>، <code>"رصد درجة"</code>)، مما يجعل أي عنوان مختلف عرضة للدمج الخاطئ.
  </div>
</div>

<div class="bug-card med">
  <div class="bug-head"><span class="badge b-med">متوسط #12</span> تضمين ملف Backup ضخم (1.43 MB) داخل حزمة المتصفح</div>
  <div class="bug-meta">الملفات: <code>src/utils/storage.ts:41</code> • <code>src/utils/supabaseClient.ts:9</code> • <code>src/data/centerBackup.json</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> يتم استيراد <code>centerBackup.json</code> (41,565 سطر / 1,425.8 KB) بشكل ثابت في كلٍ من <code>storage.ts</code> و<code>supabaseClient.ts</code>، مما يضخم حجم حزمة JavaScript الأولية ويبطئ التحميل الأول على الهواتف.
  </div>
</div>

<div class="bug-card debt">
  <div class="bug-head"><span class="badge b-debt">دين تقني #13</span> ازدواجية العملاء، قواعد IndexedDB، ومفاتيح Client ID</div>
  <div class="bug-meta">الملفات: <code>supabaseClient.ts</code> / <code>src/lib/supabase.ts</code> / <code>supabaseClient.js</code> • <code>indexedDB.ts</code> / <code>syncEngine.ts</code></div>
  <div class="bug-body">
    <strong>الوصف:</strong> يوجد 3 عملاء Supabase منفصلين، وقاعدتا IndexedDB (<code>AimanCenterDB_v1</code> و<code>AimanUnifiedOfflineDB_v3</code>)، و3 مفاتيح هوية جهاز مختلفة (<code>app_persistent_device_id</code>, <code>aiman_device_client_id_v3</code>, <code>aiman_device_id</code>)، إضافةً إلى قيم رابط ومفتاح Supabase الاحتياطية مكررة في 6 ملفات مختلفة. كما يوجد تعريفان للقوائم: <code>TabKey</code> و<code>TabType</code> في <code>src/types.ts</code>.
  </div>
</div>

<div class="bug-card debt">
  <div class="bug-head"><span class="badge b-debt">دين تقني #14</span> ملفات متضخمة (God Files) + غياب <code>strict: true</code></div>
  <div class="bug-meta">الملفات: <code>src/utils/storage.ts</code> (3,634L) • <code>AttendanceScanner.tsx</code> (3,405L) • <code>server.ts</code> (1,820L) • <code>supabaseClient.ts</code> (1,558L)</div>
  <div class="bug-body">
    <strong>الوصف:</strong> تضخم هذه الملفات يصعّب المراجعة وتصحيح الأخطاء ويزيد احتمالية تعارض الدمج (Merge Conflicts). يُنصح بتفكيك <code>AttendanceScanner.tsx</code> إلى Hooks ومكونات أصغر، وفصل مسارات <code>server.ts</code> إلى <code>routes/</code>، وتفعيل <code>strict: true</code> تدريجياً في <code>tsconfig.json</code>.
  </div>
</div>

<!-- ===================== SECTION 10: SETUP & DEPLOYMENT ===================== -->
<h2><span class="sec-num">10</span> دليل التشغيل، المتغيرات البيئية، والنشر</h2>

<h3>10.1 المتغيرات البيئية المطلوبة (<code>.env.example</code>)</h3>
<table>
  <thead>
    <tr><th style="width:32%;">المتغير</th><th style="width:18%;">أين يُستخدم؟</th><th style="width:50%;">الوصف والملاحظات</th></tr>
  </thead>
  <tbody>
    <tr><td><code>GEMINI_API_KEY</code></td><td>خادم فقط</td><td>مفتاح Google Gemini API في <code>src/server/geminiService.ts</code>. بدونه يعمل وضع Fallback المحلي تلقائياً.</td></tr>
    <tr><td><code>VITE_SUPABASE_URL</code> / <code>NEXT_PUBLIC_SUPABASE_URL</code> / <code>SUPABASE_URL</code></td><td>عميل + خادم</td><td>رابط مشروع Supabase (حالياً يحتوي الكود قيمة احتياطية ثابتة).</td></tr>
    <tr><td><code>VITE_SUPABASE_ANON_KEY</code> / <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> / <code>SUPABASE_ANON_KEY</code></td><td>عميل + خادم</td><td>المفتاح العام لـ Supabase (Publishable / Anon key).</td></tr>
    <tr><td><code>SUPABASE_SERVICE_KEY</code></td><td>سكربتات فقط</td><td>يُستخدم في <code>scripts/migrateToSupabase.cjs</code> للترحيل الكامل. <strong>ممنوع استخدامه في المتصفح!</strong></td></tr>
    <tr><td><code>VITE_FIREBASE_*</code> / <code>NEXT_PUBLIC_FIREBASE_*</code> / <code>FIREBASE_API_KEY</code></td><td>عميل + خادم</td><td>بيانات مشروع Firebase (تأتي افتراضياً من <code>firebase-applet-config.json</code> إن لم تُضبط).</td></tr>
    <tr><td><code>DISABLE_HMR</code></td><td>Vite</td><td>عند <code>true</code> يتم تعطيل Hot Module Reload ومراقبة الملفات (مفيد لبيئة AI Studio).</td></tr>
  </tbody>
</table>

<h3>10.2 ما تم ضبطه أثناء الترحيل إلى AI Studio</h3>
<div class="callout callout-ok">
  <ul style="margin:0;">
    <li>تم حذف <code>bun.lock</code> وتثبيت جميع التبعيات باستخدام <code>npm</code> لتوافق بيئة Node.js 22.</li>
    <li>تم إضافة <code>GEMINI_API_KEY</code> وباقي المتغيرات المرجعية في الكود إلى <code>.env.example</code> (قيم فارغة فقط دون أسرار).</li>
    <li>تم التحقق من نجاح البناء (<code>vite build</code> + <code>esbuild</code>) وفحص TypeScript (<code>tsc --noEmit</code>) بصفر أخطاء.</li>
    <li>تم التحقق من عمل الخادم على المنفذ <code>3000</code> (<code>0.0.0.0</code>) واستجابة <code>/api/health</code> و<code>/</code> بحالة <code>200 OK</code>.</li>
  </ul>
</div>

<div class="callout callout-warn">
  <strong>تنبيه بيئة التشغيل:</strong> في <code>package.json</code>، أمر <code>start</code> هو <code>node server.ts</code> (مطابق لمواصفات AI Studio). أما عند التشغيل اليدوي محلياً فيُفضل استخدام <code>npm run dev</code> أو بناء المشروع ثم <code>node dist/server.cjs</code> في الإنتاج.
</div>

<!-- ===================== SECTION 11: ROADMAP ===================== -->
<h2><span class="sec-num">11</span> خارطة طريق موصى بها للمهندس المستلم</h2>

<table>
  <thead>
    <tr><th style="width:18%;">المرحلة</th><th style="width:82%;">الخطوات ذات الأولوية القصوى</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>أول 48 ساعة</strong><br/><span class="small-text">(أمان وإصلاح عاجل)</span></td>
      <td>
        1. إصلاح تعارض أسماء الأعمدة في <code>cloudSendChatMessage()</code> (خطأ #2).<br/>
        2. إيقاف حذف <code>inMemoryQueue</code> في <code>smartSyncBatcher.ts</code> قبل تأكيد الكتابة الفعلية (خطأ #3).<br/>
        3. تعديل <code>isFirestoreQuotaError()</code> لعدم قفل Firestore عند أخطاء الشبكة/الصلاحيات (خطأ #4).<br/>
        4. تدوير كلمات مرور المشرفين وعدم إيداع أي مفاتيح خدمة داخل المستودع، وضبط <code>GEMINI_API_KEY</code> في أسرار البيئة.
      </td>
    </tr>
    <tr>
      <td><strong>الأسبوع الأول</strong><br/><span class="small-text">(استقرار البيانات)</span></td>
      <td>
        1. إنشاء جدول <code>exams</code> مستقل في Supabase بدلاً من دمج الامتحانات داخل <code>homework</code> (خطأ #11).<br/>
        2. إصلاح <code>homeworkLogs</code> في <code>compression.ts</code> وقبول الكائنات <code>Record</code> (خطأ #9).<br/>
        3. توحيد حفظ <code>group_time</code> ووقت التأخير الفعلي وإزالة القيم الثابتة (<code>04:00 م / 04:30 م</code>) (خطأ #10).<br/>
        4. نقل سجلات <code>devices</code> و<code>entry_exit_logs</code> من JSON على القرص إلى جداول Supabase (خطأ #7).<br/>
        5. تفعيل المصادقة الحقيقية وتقييد سياسات RLS و<code>firestore.rules</code> (خطأ #1).
      </td>
    </tr>
    <tr>
      <td><strong>المدى المتوسط</strong><br/><span class="small-text">(تحسين وتنظيف)</span></td>
      <td>
        1. إزالة الاستيراد الثابت لـ <code>src/data/centerBackup.json</code> (1.43 MB) لتسريع فتح التطبيق.<br/>
        2. توحيد عملاء Supabase في ملف واحد، وتوحيد <code>CLIENT_ID</code> وقاعدة IndexedDB واحدة.<br/>
        3. تفكيك <code>AttendanceScanner.tsx</code> و<code>storage.ts</code> و<code>server.ts</code> إلى وحدات صغيرة قابلة للاختبار.<br/>
        4. استبدال محاكاة <code>/api/notifications/fcm-dispatch</code> بإرسال FCM HTTP v1 حقيقي إذا لزم لتطبيق ولي الأمر.<br/>
        5. حساب عدادات الحضور/الغياب حتمياً من السجلات بدلاً من الزيادات الموزعة، وتفعيل <code>strict: true</code> تدريجياً.
      </td>
    </tr>
  </tbody>
</table>

<div class="callout callout-info" style="margin-top:14px;">
  <strong>ملاحظة ختامية للمهندس المستلم:</strong> تم إعداد هذا التوثيق بقراءة الكود الفعلي ومطابقة أرقام الأسطر والمخططات دون افتراضات. عند إجراء أي تعديل جوهري في جداول Supabase أو مسارات <code>server.ts</code> أو دالة الضغط، يُرجى تحديث هذا الملف وإعادة توليده عبر السكربت <code>scripts/generateHandoverPdf.mjs</code> ليبقى مرجع الفريق محدّثاً دائماً.
</div>

</body>
</html>
`;

async function main() {
  const htmlPath = path.join(ROOT, "scripts", ".handover_tmp.html");
  fs.writeFileSync(htmlPath, html, "utf-8");

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);

    await page.pdf({
      path: OUTPUT_PDF,
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="width:100%;font-family:'Noto Sans Arabic','DejaVu Sans',sans-serif;font-size:7pt;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;direction:rtl;">
        <span>الدليل الهندسي والتوثيق التقني — منظومة الأستاذة إيمان الدمشيتي</span>
        <span style="font-family:'DejaVu Sans Mono',monospace;direction:ltr;">alsaied5956-hue/system-MS-Eman-Eldamshity</span>
      </div>`,
      footerTemplate: `<div style="width:100%;font-family:'Noto Sans Arabic','DejaVu Sans',sans-serif;font-size:7pt;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;direction:rtl;">
        <span>وثيقة تسليم هندسي — جميع البيانات مستخرجة من الكود الفعلي</span>
        <span>صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></span>
      </div>`,
      margin: {
        top: "18mm",
        bottom: "18mm",
        left: "14mm",
        right: "14mm",
      },
    });

    const stat = fs.statSync(OUTPUT_PDF);
    console.log(`Generated PDF successfully: ${OUTPUT_PDF} (${Math.round(stat.size / 1024)} KB)`);
  } finally {
    await browser.close();
    if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
  }
}

main().catch((err) => {
  console.error("Failed to generate PDF:", err);
  process.exit(1);
});

import React, { useState, useEffect } from "react";
import { UserAccount, GradeName, GRADE_ORDER } from "../types";
import { DEFAULT_GRADE_PRICES, getWhatsAppMode, setWhatsAppMode } from "../utils/helpers";
import {
  KeyRound,
  Tag,
  ShieldCheck,
  CheckCircle,
  MessageSquare,
  Globe,
  Smartphone,
  Sun,
  Moon,
  Palette,
  ExternalLink,
  Sparkles,
  Download,
  Lock,
  FileCheck2,
  AlertTriangle,
} from "lucide-react";
import {
  exportFullBackupFromSupabase,
  encryptBackupInBrowser,
  decryptAndVerifyBackupFile,
  triggerJsonDownload,
  type BackupVerificationReport,
} from "../utils/backupExporter";

interface SettingsTabProps {
  currentUser: UserAccount;
  groupPrices: Record<GradeName, number>;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  onChangePassword: (currentPass: string, newPass: string) => Promise<void>;
  onUpdateGroupPrice: (grade: GradeName, newPrice: number) => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  currentUser,
  groupPrices,
  theme = "dark",
  onToggleTheme,
  onChangePassword,
  onUpdateGroupPrice,
}) => {
  // Password Change State
  const [currentPass, setCurrentPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [isChangingPass, setIsChangingPass] = useState(false);

  // WhatsApp Mode State
  const [waMode, setWaMode] = useState<"web" | "app">("web");

  useEffect(() => {
    setWaMode(getWhatsAppMode());
  }, []);

  const handleWhatsAppModeChange = (mode: "web" | "app") => {
    setWaMode(mode);
    setWhatsAppMode(mode);
  };

  // Group Price State
  const [selectedGrade, setSelectedGrade] = useState<GradeName>("الصف الرابع الابتدائي");
  const [priceInput, setPriceInput] = useState<number>(
    groupPrices["الصف الرابع الابتدائي"] ?? DEFAULT_GRADE_PRICES["الصف الرابع الابتدائي"] ?? 100
  );

  // Admin Backup & Verification State (Phase 4)
  const [backupPass, setBackupPass] = useState("");
  const [backupPassConfirm, setBackupPassConfirm] = useState("");
  const [verifyPass, setVerifyPass] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: "ok" | "err" | "info"; text: string } | null>(null);
  const [verifyReport, setVerifyReport] = useState<BackupVerificationReport | null>(null);

  const handleEncryptedBackupDownload = async () => {
    setBackupStatus(null);
    if (backupPass.length < 10) {
      setBackupStatus({ type: "err", text: "كلمة سر تشفير النسخة لازم تكون 10 أحرف على الأقل." });
      return;
    }
    if (backupPass !== backupPassConfirm) {
      setBackupStatus({ type: "err", text: "كلمتا سر التشفير غير متطابقتين." });
      return;
    }
    setBackupBusy(true);
    try {
      const payload = await exportFullBackupFromSupabase((msg) =>
        setBackupStatus({ type: "info", text: msg })
      );
      setBackupStatus({ type: "info", text: "جارٍ تشفير النسخة الاحتياطية (AES-256-GCM)..." });
      const envelope = await encryptBackupInBrowser(payload, backupPass);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      triggerJsonDownload(envelope, `ms_eman_backup_${stamp}.enc.json`);
      setBackupPass("");
      setBackupPassConfirm("");
      setBackupStatus({
        type: "ok",
        text: `تم تحميل النسخة المشفرة بنجاح (${payload.manifest.totalRows} سجل). احتفظ بكلمة السر في مكان آمن.`,
      });
    } catch (err: any) {
      setBackupStatus({ type: "err", text: err?.message || "فشل تصدير النسخة المشفرة." });
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePlainBackupDownload = async () => {
    setBackupStatus(null);
    setBackupBusy(true);
    try {
      const payload = await exportFullBackupFromSupabase((msg) =>
        setBackupStatus({ type: "info", text: msg })
      );
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      triggerJsonDownload(payload, `ms_eman_backup_${stamp}.json`);
      setBackupStatus({
        type: "ok",
        text: `تم تحميل نسخة JSON غير مشفرة (${payload.manifest.totalRows} سجل) — احفظها في مكان خاص ولا تشاركها.`,
      });
    } catch (err: any) {
      setBackupStatus({ type: "err", text: err?.message || "فشل تصدير النسخة الاحتياطية." });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleVerifyBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setVerifyReport(null);
    setBackupStatus({ type: "info", text: "جارٍ فحص سلامة ملف النسخة الاحتياطية..." });
    try {
      const text = await file.text();
      const report = await decryptAndVerifyBackupFile(text, verifyPass);
      setVerifyReport(report);
      setBackupStatus(
        report.ok
          ? { type: "ok", text: `النسخة سليمة وجاهزة للاسترجاع (${report.totalRows} سجل).` }
          : { type: "err", text: "فشل التحقق من سلامة الملف. راجع تفاصيل الفحص بالأسفل." }
      );
    } catch (err: any) {
      setBackupStatus({ type: "err", text: err?.message || "تعذر قراءة الملف." });
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass !== confirmPass) {
      alert("⚠️ كلمة المرور الجديدة وتأكيدها غير متطابقين!");
      return;
    }
    if (!newPass.trim() || newPass.trim().length < 8) {
      alert("⚠️ يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف!");
      return;
    }

    setIsChangingPass(true);
    try {
      await onChangePassword(currentPass, newPass.trim());
      alert("✅ تم تغيير كلمة المرور بنجاح عبر Supabase Auth!");
      setCurrentPass("");
      setNewPass("");
      setConfirmPass("");
    } catch (err: any) {
      alert(`❌ ${err?.message || "فشل تغيير كلمة المرور."}`);
    } finally {
      setIsChangingPass(false);
    }
  };

  const handleGradeSelect = (grade: GradeName) => {
    setSelectedGrade(grade);
    setPriceInput(groupPrices[grade] ?? DEFAULT_GRADE_PRICES[grade] ?? 100);
  };

  const handleSavePrice = (e: React.FormEvent) => {
    e.preventDefault();
    if (priceInput <= 0) {
      alert("⚠️ يرجى إدخال سعر اشتراك صحيح!");
      return;
    }

    onUpdateGroupPrice(selectedGrade, priceInput);
    alert(`✅ تم تحديث سعر الاشتراك الافتراضي لـ (${selectedGrade}) بـ ${priceInput} ج.م بنجاح!`);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Theme Settings Card (Dark / Light Mode) */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl shadow-2xl space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-indigo-500/20">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md">
            <Palette className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-fancy text-amber-300">
              مظهر المنظومة (الوضع المظلم / الوضع الفاتح)
            </h2>
            <p className="text-xs text-slate-400 font-tajawal mt-0.5">
              اختر المظهر المريح لعينيك أثناء العمل والمتابعة
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1 font-tajawal">
          {/* Dark Mode Card */}
          <button
            type="button"
            onClick={() => {
              if (theme !== "dark" && onToggleTheme) onToggleTheme();
            }}
            className={`p-4.5 rounded-2xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
              theme === "dark"
                ? "bg-slate-900/90 border-amber-400 shadow-lg ring-2 ring-amber-400/30"
                : "bg-slate-900/40 border-indigo-500/20 opacity-70 hover:opacity-100 hover:border-amber-400/40"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-slate-950 text-amber-400 border border-amber-500/20">
                  <Moon className="w-5 h-5" />
                </div>
                <span className="font-bold text-sm text-slate-100">الوضع المظلم (Dark)</span>
              </div>
              {theme === "dark" && (
                <span className="text-[10px] bg-amber-400 text-slate-950 font-black px-2.5 py-0.5 rounded-full">
                  المفعل حالياً
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              مظهر ليلي كلاسيكي فاخر بألوان كحلية وذهبية مريحة للعين.
            </p>
          </button>

          {/* Light Mode Card */}
          <button
            type="button"
            onClick={() => {
              if (theme !== "light" && onToggleTheme) onToggleTheme();
            }}
            className={`p-4.5 rounded-2xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
              theme === "light"
                ? "bg-amber-50 border-amber-500 shadow-lg ring-2 ring-amber-500/40 text-slate-900"
                : "bg-slate-900/40 border-indigo-500/20 opacity-70 hover:opacity-100 hover:border-amber-400/40"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-500 text-slate-900">
                  <Sun className="w-5 h-5" />
                </div>
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">الوضع الفاتح (Light)</span>
              </div>
              {theme === "light" && (
                <span className="text-[10px] bg-amber-500 text-black font-black px-2.5 py-0.5 rounded-full">
                  المفعل حالياً
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              مظهر نهاري ناصع وفائق الوضوح ومثالي للقاعات والطباعة.
            </p>
          </button>
        </div>
      </div>

      {/* Change Password Card */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl shadow-2xl space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-indigo-500/20">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-fancy text-amber-300">
              تغيير كلمة مرور الحساب الحالي ({currentUser.username})
            </h2>
            <p className="text-xs text-slate-400 font-tajawal mt-0.5">
              تحديث كلمة المرور مع الحفظ الفوري والتزامن السحابي
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordSubmit} className="space-y-4 text-xs font-bold font-tajawal">
          <div className="space-y-1.5">
            <label className="text-slate-300">كلمة المرور الحالية *</label>
            <input
              type="password"
              required
              value={currentPass}
              onChange={(e) => setCurrentPass(e.target.value)}
              placeholder="أدخل كلمة المرور الحالية"
              className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-3 rounded-2xl outline-none focus:border-amber-400 transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300">كلمة المرور الجديدة *</label>
            <input
              type="password"
              required
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="أدخل كلمة المرور الجديدة"
              className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-3 rounded-2xl outline-none focus:border-amber-400 transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300">تأكيد كلمة المرور الجديدة *</label>
            <input
              type="password"
              required
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              placeholder="أعد إدخال كلمة المرور الجديدة"
              className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-3 rounded-2xl outline-none focus:border-amber-400 transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={isChangingPass}
            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 hover:from-amber-300 hover:to-yellow-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
          >
            {isChangingPass ? "جاري التحديث..." : "تحديث كلمة المرور 🔒"}
          </button>
        </form>
      </div>

      {/* WhatsApp Sending Engine Target */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl shadow-2xl space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-indigo-500/20">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-md">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-fancy text-emerald-300">
              طريقة فتح وإرسال رسائل WhatsApp
            </h2>
            <p className="text-xs text-slate-400 font-tajawal mt-0.5">
              اختر بين فتح WhatsApp Web على المتصفح أو فتح تطبيق الواتساب المثبت
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1 font-tajawal">
          {/* Mode Web */}
          <button
            type="button"
            onClick={() => handleWhatsAppModeChange("web")}
            className={`p-4.5 rounded-2xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
              waMode === "web"
                ? "bg-emerald-500/20 border-emerald-400 shadow-lg ring-2 ring-emerald-400/30"
                : "bg-slate-900/40 border-indigo-500/20 hover:border-emerald-400/40"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Globe className="w-5 h-5" />
                </div>
                <span className="font-bold text-sm text-slate-100">WhatsApp Web (الموصى به)</span>
              </div>
              {waMode === "web" && (
                <span className="text-[10px] bg-emerald-400 text-slate-950 font-black px-2.5 py-0.5 rounded-full">
                  المفعل حالياً
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              يفتح متصفح Google Chrome تلقائياً مع تجهيز المحادثة ورقم ولي الأمر ونص الرسالة بالكامل للضغط على إرسال فورا.
            </p>
          </button>

          {/* Mode App */}
          <button
            type="button"
            onClick={() => handleWhatsAppModeChange("app")}
            className={`p-4.5 rounded-2xl border text-right transition-all flex flex-col justify-between cursor-pointer ${
              waMode === "app"
                ? "bg-emerald-500/20 border-emerald-400 shadow-lg ring-2 ring-emerald-400/30"
                : "bg-slate-900/40 border-indigo-500/20 hover:border-emerald-400/40"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30">
                  <Smartphone className="w-5 h-5" />
                </div>
                <span className="font-bold text-sm text-slate-100">تطبيق WhatsApp للكمبيوتر</span>
              </div>
              {waMode === "app" && (
                <span className="text-[10px] bg-emerald-400 text-slate-950 font-black px-2.5 py-0.5 rounded-full">
                  المفعل حالياً
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              يقوم بفتح تطبيق WhatsApp المثبت على جهازك مباشرة (<span className="font-mono text-sky-400">wa.me</span>).
            </p>
          </button>
        </div>
      </div>

      {/* Default Grade Prices Card */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl shadow-2xl space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-indigo-500/20">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md">
            <Tag className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-fancy text-amber-300">
              تحديد أسعار الاشتراكات الشهرية الافتراضية لكل صف
            </h2>
            <p className="text-xs text-slate-400 font-tajawal mt-0.5">
              هذه الأسعار تطبق تلقائياً عند إضافة طالب جديد مالم يتم تحديد سعر مخصص له
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePrice} className="space-y-4 text-xs font-bold font-tajawal">
          <div className="space-y-1.5">
            <label className="text-slate-300">اختر الصف الدراسي:</label>
            <select
              value={selectedGrade}
              onChange={(e) => handleGradeSelect(e.target.value as GradeName)}
              className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-3 rounded-2xl outline-none"
            >
              {GRADE_ORDER.map((grade) => (
                <option key={grade} value={grade} className="bg-slate-900 text-white">
                  {grade}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300">
              سعر الاشتراك الشهري الافتراضي للصف (بالجنيه المصري):
            </label>
            <input
              type="number"
              min={1}
              required
              value={priceInput}
              onChange={(e) => setPriceInput(Number(e.target.value))}
              className="w-full bg-[#080d1e] border border-amber-400 text-amber-300 font-black px-4 py-3 rounded-2xl text-lg outline-none font-mono"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 hover:from-amber-300 hover:to-yellow-100 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 cursor-pointer transition-all"
          >
            حفظ وتثبيت سعر الصف 💵
          </button>
        </form>
      </div>

      {/* Admin-Only Backup & Verification Card (Phase 4) */}
      {currentUser.role === "admin" && (
        <div className="glass-panel border border-emerald-500/30 p-6 md:p-8 rounded-3xl shadow-2xl space-y-5 font-tajawal">
          <div className="flex items-center gap-3.5 pb-4 border-b border-indigo-500/20">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-md">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold font-fancy text-emerald-300">
                النسخ الاحتياطي المشفر والتحقق من السلامة
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                تصدير كامل لجميع الجداول (بدون أي حد أقصى للصفوف) وتشفير AES-256-GCM داخل المتصفح
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
            <div className="space-y-1.5">
              <label className="text-slate-300">كلمة سر تشفير النسخة (10+ أحرف)</label>
              <input
                type="password"
                value={backupPass}
                onChange={(e) => setBackupPass(e.target.value)}
                placeholder="••••••••••"
                className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl outline-none focus:border-emerald-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-slate-300">تأكيد كلمة سر التشفير</label>
              <input
                type="password"
                value={backupPassConfirm}
                onChange={(e) => setBackupPassConfirm(e.target.value)}
                placeholder="••••••••••"
                className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleEncryptedBackupDownload}
              className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer transition-all"
            >
              <Lock className="w-4 h-4" />
              <span>تحميل نسخة مشفرة (.enc.json)</span>
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={handlePlainBackupDownload}
              className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 disabled:opacity-50 font-bold text-xs cursor-pointer transition-all"
            >
              <Download className="w-4 h-4" />
              <span>نسخة JSON غير مشفرة</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
              <FileCheck2 className="w-4 h-4" />
              <span>فحص سلامة ملف نسخة احتياطية (قراءة فقط — لا يعدّل البيانات الحية)</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                value={verifyPass}
                onChange={(e) => setVerifyPass(e.target.value)}
                placeholder="كلمة سر فك التشفير (لو الملف .enc.json)"
                className="flex-1 bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl text-xs outline-none focus:border-indigo-400"
              />
              <label className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer">
                <FileCheck2 className="w-4 h-4" />
                <span>اختر ملف للفحص</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleVerifyBackupFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {backupStatus && (
            <div
              className={`px-4 py-3 rounded-2xl text-xs font-bold border flex items-center gap-2 ${
                backupStatus.type === "ok"
                  ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-200"
                  : backupStatus.type === "err"
                  ? "bg-rose-950/50 border-rose-500/40 text-rose-200"
                  : "bg-indigo-950/50 border-indigo-500/40 text-indigo-200"
              }`}
            >
              {backupStatus.type === "ok" ? (
                <CheckCircle className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{backupStatus.text}</span>
            </div>
          )}

          {verifyReport && (
            <div className="p-4 rounded-2xl bg-[#080d1e] border border-slate-700 text-xs space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span className={verifyReport.ok ? "text-emerald-400" : "text-rose-400"}>
                  {verifyReport.ok ? "✅ الفحص ناجح" : "❌ الفحص اكتشف أخطاء"}
                </span>
                <span className="text-slate-400 font-mono">
                  {verifyReport.wasEncrypted ? "مشفّر (AES-256-GCM)" : "JSON غير مشفّر"} • {verifyReport.totalRows} صف
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px] text-slate-300">
                {Object.entries(verifyReport.rowCounts).map(([t, c]) => (
                  <div key={t} className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                    <span>{t}</span>
                    <span className="text-amber-300 font-bold">{c}</span>
                  </div>
                ))}
              </div>
              {verifyReport.errors.length > 0 && (
                <ul className="list-disc pr-5 text-rose-300 space-y-1">
                  {verifyReport.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
              {verifyReport.warnings.length > 0 && (
                <ul className="list-disc pr-5 text-amber-300 space-y-1">
                  {verifyReport.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* External System Link Card */}
      <div className="glass-panel border border-amber-500/40 p-6 md:p-8 rounded-3xl shadow-2xl space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-indigo-500/20">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 bg-gradient-to-br from-amber-500/30 to-amber-600/20 text-amber-400 border border-amber-500/40 rounded-2xl flex items-center justify-center shadow-inner">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold font-fancy text-amber-300">
                منظومة الأستاذة إيمان الدمشيتي (الرابط الخارجي)
              </h2>
              <p className="text-xs text-slate-400 font-tajawal mt-0.5">
                الانتقال المباشر للمنظومة الخارجية بضغطة زر واحدة
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2">
          <a
            href="https://the-system-for-ms-eman-eldamshity-p.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 hover:from-amber-300 hover:to-yellow-100 text-slate-950 font-black text-sm shadow-xl shadow-amber-500/25 transition-all flex items-center justify-center gap-3 transform hover:-translate-y-0.5 cursor-pointer no-underline font-tajawal"
          >
            <ExternalLink className="w-5 h-5 text-slate-950 stroke-[2.5]" />
            <span className="text-sm font-black tracking-wide">
              فتح منظومة الأستاذة إيمان الدمشيتي 🚀
            </span>
          </a>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from "react";
import { UserAccount } from "../types";
import { TEACHER_NAME } from "../utils/helpers";
import { signInStaff } from "../utils/auth";
import { isSupabaseConfigured } from "../utils/envConfig";
import { Lock, Mail, KeyRound, ArrowLeft, Sparkles, ShieldCheck, AlertTriangle } from "lucide-react";

interface AuthOverlayProps {
  onLoginSuccess: (user: UserAccount) => void;
}

export const AuthOverlay: React.FC<AuthOverlayProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setIsSubmitting(true);

    try {
      const profile = await signInStaff(email, passwordInput);
      onLoginSuccess(profile);
    } catch (err: any) {
      setErrorMsg(err?.message || "تعذر تسجيل الدخول. يرجى التحقق من البيانات والمحاولة مرة أخرى.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#060a14] flex items-center justify-center p-4 overflow-y-auto">
      {/* Background Decorative Gradients */}
      <div className="absolute top-1/4 -right-24 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-sky-500/5 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-md w-full glass-panel border-2 border-amber-500/30 p-6 md:p-8 rounded-3xl shadow-2xl relative z-10 space-y-6 my-auto">
        {/* Brand Showcase */}
        <div className="text-center space-y-2.5">
          <div className="relative inline-block">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-gradient-to-tr from-amber-600 via-amber-400 to-yellow-200 flex items-center justify-center text-slate-950 font-black text-3xl shadow-2xl shadow-amber-500/30 border-2 border-amber-300/60">
              إ
            </div>
            <div className="absolute -bottom-1 -left-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-[#090e1a] flex items-center justify-center shadow-md">
              <Sparkles className="w-3 h-3 text-slate-950" />
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-black text-white tracking-tight flex items-center justify-center gap-2">
              <span>منظومة</span>
              <span className="gold-gradient-text">{TEACHER_NAME}</span>
            </h1>
            <p className="text-xs text-slate-400 font-semibold mt-1">
              دخول الإدارة والمساعدين عبر حسابات Supabase Auth المؤمّنة
            </p>
          </div>

          <div className="inline-flex items-center gap-2 bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 px-3.5 py-1.5 rounded-xl text-[11px] font-bold shadow-inner">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>مصادقة حقيقية وصلاحيات محمية بقواعد RLS</span>
          </div>
        </div>

        {!isSupabaseConfigured && (
          <div className="p-3.5 bg-amber-500/15 border border-amber-500/40 text-amber-200 rounded-2xl text-xs font-bold flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              إعدادات الاتصال بـ Supabase غير مضبوطة. أضف{" "}
              <code className="font-mono text-[11px]">VITE_SUPABASE_URL</code> و{" "}
              <code className="font-mono text-[11px]">VITE_SUPABASE_ANON_KEY</code> في متغيرات البيئة ثم أعد التشغيل.
            </span>
          </div>
        )}

        {/* Staff Login Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs font-bold" autoComplete="on">
          {errorMsg && (
            <div className="p-3.5 bg-rose-500/15 border border-rose-500/40 text-rose-300 rounded-2xl text-center font-bold shadow-lg">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="staff-email" className="text-slate-300 font-black flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-amber-400" />
              <span>البريد الإلكتروني:</span>
            </label>
            <div className="relative">
              <input
                id="staff-email"
                type="email"
                name="email"
                required
                autoFocus
                autoComplete="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@example.com"
                className="w-full bg-[#070c17] border-2 border-amber-500/30 focus:border-amber-400 text-white px-4 py-3.5 rounded-2xl outline-none font-mono text-sm pr-11 shadow-inner focus:ring-2 focus:ring-amber-400/20 transition-all placeholder:text-slate-600 text-left"
              />
              <Mail className="w-4 h-4 text-amber-400/60 absolute right-4 top-4 pointer-events-none" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="staff-password" className="text-slate-300 font-black flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>كلمة المرور:</span>
            </label>
            <div className="relative">
              <input
                id="staff-password"
                type="password"
                name="password"
                required
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="أدخل كلمة المرور الخاصة بحسابك"
                className="w-full bg-[#070c17] border-2 border-amber-500/30 focus:border-amber-400 text-white px-4 py-3.5 rounded-2xl outline-none font-mono text-sm pr-11 shadow-inner focus:ring-2 focus:ring-amber-400/20 transition-all placeholder:text-slate-600"
              />
              <Lock className="w-4 h-4 text-amber-400/60 absolute right-4 top-4 pointer-events-none" />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !isSupabaseConfigured}
            className="w-full py-4 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 hover:from-amber-400 hover:to-yellow-200 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-sm rounded-2xl shadow-xl shadow-amber-500/25 transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer border border-amber-300/40 mt-2"
          >
            <span>{isSubmitting ? "جاري التحقق..." : "تسجيل الدخول للمنظومة"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </form>

        <p className="text-[11px] text-center text-slate-500 font-medium leading-relaxed">
          بوابة أولياء الأمور مغلقة حالياً وسيتم تفعيلها فور تحديد طريقة الدخول المناسبة (بدون رسائل SMS مدفوعة).
        </p>
      </div>
    </div>
  );
};

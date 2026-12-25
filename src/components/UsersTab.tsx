import React, { useState } from "react";
import { UserAccount, PermissionKey } from "../types";
import { ALL_PERMISSIONS } from "../utils/storage";
import { Users, Shield, Edit3, CheckCircle2, Ban, Info } from "lucide-react";

interface UsersTabProps {
  usersList: UserAccount[];
  currentUser: UserAccount;
  onAddUser: (user: UserAccount) => void | Promise<void>;
  onUpdateUser: (originalUsername: string, updated: UserAccount) => void | Promise<void>;
  onDeleteUser: (username: string) => void | Promise<void>;
}

const PERMISSION_LABELS: Record<PermissionKey, string> = {
  add_student: "إضافة طالب جديد",
  edit_student: "تعديل بيانات الطالب",
  delete_student: "حذف الطلاب",
  change_status: "تغيير حالة الحضور",
  pay_expenses: "إثبات دفع الاشتراك",
  view_revenues: "رؤية الإيرادات والإحصائيات",
  add_grades: "رصد الدرجات",
  send_messages: "إرسال الرسائل والمراسلة",
  manage_prices: "تعديل أسعار المجموعات",
  early_warning: "نظام الإنذار المبكر",
  certificates: "إصدار شهادات التقدير",
  excel_integration: "استيراد وتصدير Excel",
};

export const UsersTab: React.FC<UsersTabProps> = ({
  usersList,
  currentUser,
  onUpdateUser,
}) => {
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [originalEditUsername, setOriginalEditUsername] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleOpenEdit = (user: UserAccount) => {
    setOriginalEditUsername(user.username);
    setEditingUser({ ...user });
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    const trimmedUsername = editingUser.username.trim();
    if (!trimmedUsername) {
      alert("يرجى إدخال اسم المستخدم!");
      return;
    }

    const isDuplicate = usersList.some(
      (u) =>
        u.username.toLowerCase() === trimmedUsername.toLowerCase() &&
        u.username.toLowerCase() !== originalEditUsername.toLowerCase()
    );
    if (isDuplicate) {
      alert(`اسم المستخدم (${trimmedUsername}) مستخدم بالفعل لحساب آخر!`);
      return;
    }

    setIsSaving(true);
    try {
      const normalizedRole = editingUser.role === "admin" ? "admin" : "assistant";
      await onUpdateUser(originalEditUsername, {
        ...editingUser,
        username: trimmedUsername,
        role: normalizedRole,
        permissions:
          normalizedRole === "admin" ? [...ALL_PERMISSIONS] : editingUser.permissions || [],
      });
      alert("تم تحديث صلاحيات المستخدم بنجاح!");
      setEditingUser(null);
    } catch (err: any) {
      alert(err?.message || "فشل تحديث بيانات المستخدم.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (user: UserAccount) => {
    const nextActive = user.isActive === false;
    try {
      await onUpdateUser(user.username, { ...user, isActive: nextActive });
    } catch (err: any) {
      alert(err?.message || "فشل تغيير حالة الحساب.");
    }
  };

  const adminCount = usersList.filter((u) => u.role === "admin" && u.isActive !== false).length;

  return (
    <div className="space-y-6 font-tajawal">
      {/* Admin Guidance Card (no plaintext password creation in browser!) */}
      <div className="glass-panel p-6 md:p-8 rounded-3xl shadow-2xl space-y-4 border-amber-500/30">
        <div className="flex items-center gap-3.5 pb-3 border-b border-indigo-500/20">
          <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-2xl flex items-center justify-center shadow-md">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-fancy text-amber-300">
              إدارة صلاحيات الموظفين (Supabase Auth + staff_profiles)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              لا يتم تخزين أي كلمات مرور داخل المتصفح أو قاعدة البيانات العامة.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/30 text-sky-200 text-xs font-medium leading-relaxed flex items-start gap-2.5">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <div>
            لإضافة موظف جديد أو إعادة تعيين كلمة مرور موظف: أنشئ الحساب من{" "}
            <strong className="text-white">Supabase Dashboard &rarr; Authentication &rarr; Users</strong>{" "}
            ثم أضف صفه في جدول <code className="font-mono text-amber-300">public.staff_profiles</code>{" "}
            (لأن إنشاء/تعديل كلمات مرور الآخرين يتطلب مفتاح <code className="font-mono">service_role</code>{" "}
            الممنوع وصوله للمتصفح). بعد إضافته يمكنك تعديل دوره وصلاحياته أو تعطيله من هنا مباشرة.
          </div>
        </div>
      </div>

      {/* Users List Table */}
      <div className="glass-panel rounded-3xl overflow-hidden shadow-2xl border-indigo-500/20">
        <div className="p-4 border-b border-indigo-500/20 bg-slate-900/80 flex items-center justify-between">
          <h3 className="font-bold font-fancy text-base text-amber-300 flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400" />
            <span>قائمة الموظفين المسجلين ({usersList.length})</span>
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900/90 text-amber-300 font-bold font-fancy border-b border-indigo-500/20">
                <th className="p-3.5">الاسم / المستخدم</th>
                <th className="p-3.5">البريد الإلكتروني</th>
                <th className="p-3.5">نوع الحساب</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5">الصلاحيات</th>
                <th className="p-3.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {usersList.map((user) => {
                const isOnlyActiveAdmin =
                  user.role === "admin" && user.isActive !== false && adminCount <= 1;
                const isCurrentActive =
                  (user.id && currentUser.id && user.id === currentUser.id) ||
                  user.username.trim().toLowerCase() === currentUser.username.trim().toLowerCase();

                return (
                  <tr key={user.id || user.username} className="hover:bg-amber-500/5 transition-colors">
                    <td className="p-3.5 font-bold text-slate-100 font-fancy">
                      <div className="flex items-center gap-2">
                        <span>{user.displayName || user.username}</span>
                        {isCurrentActive && (
                          <span className="text-[10px] text-amber-400 font-bold bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full">
                            حسابك
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-300 font-mono text-[11px]" dir="ltr">
                      {user.email || "—"}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`px-3 py-1 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 ${
                          user.role === "admin"
                            ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                            : "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                        }`}
                      >
                        {user.role === "admin" ? "مسؤول كامل (أدمن)" : "مساعد / سكرتارية"}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {user.isActive === false ? (
                        <span className="text-rose-300 font-bold text-[11px]">معطّل</span>
                      ) : (
                        <span className="text-emerald-300 font-bold text-[11px]">نشط</span>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-400 max-w-xs text-[11px] truncate">
                      {user.role === "admin"
                        ? "كافة الصلاحيات مفتوحة"
                        : user.permissions?.map((p) => PERMISSION_LABELS[p] || p).join("، ") ||
                          "بدون صلاحيات"}
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(user)}
                          className="px-3 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل</span>
                        </button>

                        {!isOnlyActiveAdmin && !isCurrentActive && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(user)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all border ${
                              user.isActive === false
                                ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30"
                            }`}
                          >
                            {user.isActive === false ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>تفعيل</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3 h-3" />
                                <span>تعطيل</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit User Modal (roles & permissions only, no passwords!) */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="glass-panel border-amber-500/40 p-6 md:p-8 rounded-3xl max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-base font-bold font-fancy text-amber-300 border-b border-indigo-500/20 pb-3 flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-amber-400" />
              <span>تعديل صلاحيات الحساب ({originalEditUsername})</span>
            </h3>

            <form onSubmit={handleSaveEditUser} className="space-y-4 text-xs font-bold font-tajawal">
              <div className="space-y-1.5">
                <label className="text-slate-300">اسم المستخدم:</label>
                <input
                  type="text"
                  required
                  value={editingUser.username}
                  onChange={(e) => setEditingUser({ ...editingUser, username: e.target.value })}
                  className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300">الاسم الظاهر:</label>
                <input
                  type="text"
                  value={editingUser.displayName || ""}
                  onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                  className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300">نوع الحساب:</label>
                <select
                  value={editingUser.role === "admin" ? "admin" : "assistant"}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      role: e.target.value as "admin" | "assistant",
                    })
                  }
                  className="w-full bg-[#080d1e] border border-indigo-500/30 text-slate-100 px-4 py-2.5 rounded-2xl outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="assistant" className="bg-slate-900 text-white">مساعد / سكرتارية</option>
                  <option value="admin" className="bg-slate-900 text-white">مسؤول كامل (أدمن)</option>
                </select>
              </div>

              {editingUser.role !== "admin" && (
                <div className="glass-card p-3.5 rounded-2xl border-indigo-500/30 space-y-2.5 max-h-48 overflow-y-auto">
                  <label className="text-amber-300 text-xs font-fancy block">الصلاحيات:</label>
                  {ALL_PERMISSIONS.map((perm) => {
                    const isChecked = editingUser.permissions?.includes(perm) ?? false;
                    return (
                      <label
                        key={perm}
                        className="flex items-center gap-2.5 text-slate-300 text-xs cursor-pointer p-1.5 rounded-xl hover:bg-white/5"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            const cur = editingUser.permissions || [];
                            const updated = cur.includes(perm)
                              ? cur.filter((p) => p !== perm)
                              : [...cur, perm];
                            setEditingUser({ ...editingUser, permissions: updated });
                          }}
                          className="w-4 h-4 accent-amber-400 cursor-pointer"
                        />
                        <span>{PERMISSION_LABELS[perm]}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-5 py-2.5 rounded-2xl bg-slate-800/80 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200 hover:from-amber-300 text-slate-950 font-black cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
                >
                  {isSaving ? "جاري الحفظ..." : "حفظ التعديلات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

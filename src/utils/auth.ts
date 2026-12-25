/**
 * src/utils/auth.ts
 * Real Supabase Auth helper for staff (admin / assistant).
 * No plaintext passwords, no default users, no master bypasses.
 * Service role key NEVER touches the browser.
 */

import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";
import { isSupabaseConfigured } from "./envConfig";
import type { PermissionKey, UserAccount } from "../types";
import { openIndexedDB } from "./indexedDB";
import { ARCHITECTURE_DB_CONFIG } from "../architecture/dbSchema";

const CACHED_STAFF_PROFILE_KEY = "cached_staff_profile_v1";

async function saveCachedStaffProfile(profile: UserAccount): Promise<void> {
  try {
    const db = await openIndexedDB();
    if (!db) return;
    const sanitized: UserAccount = {
      id: profile.id,
      username: profile.username,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
      permissions: Array.isArray(profile.permissions) ? profile.permissions : [],
      isActive: profile.isActive !== false,
    };
    const tx = db.transaction(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE, "readwrite");
    tx.objectStore(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE).put({
      key: CACHED_STAFF_PROFILE_KEY,
      value: sanitized,
    });
  } catch {
    // Non-fatal
  }
}

export async function clearCachedStaffProfile(): Promise<void> {
  try {
    const db = await openIndexedDB();
    if (!db) return;
    const tx = db.transaction(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE, "readwrite");
    tx.objectStore(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE).delete(CACHED_STAFF_PROFILE_KEY);
  } catch {
    // Non-fatal
  }
}

export async function loadCachedStaffProfileForOffline(expectedUserId: string): Promise<UserAccount | null> {
  if (!expectedUserId) return null;
  try {
    const db = await openIndexedDB();
    if (!db) return null;
    return await new Promise<UserAccount | null>((resolve) => {
      const tx = db.transaction(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE, "readonly");
      const req = tx.objectStore(ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE).get(CACHED_STAFF_PROFILE_KEY);
      req.onsuccess = () => {
        const val = req.result?.value as UserAccount | undefined;
        if (val && val.id === expectedUserId && val.isActive !== false) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

interface StaffProfileRow {
  user_id: string;
  username: string;
  display_name: string | null;
  email: string | null;
  role: "admin" | "assistant";
  permissions: PermissionKey[] | null;
  is_active: boolean;
}

function mapProfileRow(row: StaffProfileRow): UserAccount {
  return {
    id: row.user_id,
    username: row.username,
    email: row.email || undefined,
    displayName: row.display_name || undefined,
    role: row.role,
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    isActive: row.is_active,
  };
}

export async function fetchStaffProfileByUserId(userId: string): Promise<UserAccount | null> {
  if (!isSupabaseConfigured || !userId) return null;
  const { data, error } = await supabase
    .from("staff_profiles")
    .select("user_id, username, display_name, email, role, permissions, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`تعذر التحقق من صلاحيات الحساب: ${error.message}`);
  }
  if (!data) return null;
  const profile = mapProfileRow(data as StaffProfileRow);
  saveCachedStaffProfile(profile).catch(() => {});
  return profile;
}

export async function fetchAllStaffProfiles(): Promise<UserAccount[]> {
  if (!isSupabaseConfigured) {
    throw new Error("إعدادات Supabase غير مكتملة (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).");
  }
  const { data, error } = await supabase
    .from("staff_profiles")
    .select("user_id, username, display_name, email, role, permissions, is_active")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`تعذر تحميل قائمة الموظفين: ${error.message}`);
  }
  return (data || []).map((row) => mapProfileRow(row as StaffProfileRow));
}

export async function updateStaffProfile(
  userId: string,
  updates: {
    username?: string;
    displayName?: string;
    role?: "admin" | "assistant";
    permissions?: PermissionKey[];
    isActive?: boolean;
  }
): Promise<UserAccount> {
  if (!isSupabaseConfigured) {
    throw new Error("إعدادات Supabase غير مكتملة.");
  }
  const payload: Record<string, unknown> = {};
  if (updates.username !== undefined) payload.username = updates.username.trim();
  if (updates.displayName !== undefined) payload.display_name = updates.displayName.trim();
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.permissions !== undefined) payload.permissions = updates.permissions;
  if (updates.isActive !== undefined) payload.is_active = updates.isActive;

  const { data, error } = await supabase
    .from("staff_profiles")
    .update(payload)
    .eq("user_id", userId)
    .select("user_id, username, display_name, email, role, permissions, is_active")
    .single();

  if (error) {
    throw new Error(`فشل تحديث بيانات وصلاحيات الحساب: ${error.message}`);
  }
  return mapProfileRow(data as StaffProfileRow);
}

export async function signInStaff(email: string, password: string): Promise<UserAccount> {
  if (!isSupabaseConfigured) {
    throw new Error(
      "إعدادات Supabase غير مضبوطة. أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY في متغيرات البيئة."
    );
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error("يرجى إدخال البريد الإلكتروني وكلمة المرور.");
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data.user) {
    throw new Error(error?.message || "البريد الإلكتروني أو كلمة المرور غير صحيحة.");
  }

  const profile = await fetchStaffProfileByUserId(data.user.id);
  if (!profile) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error("هذا الحساب غير مسجل ضمن طاقم الإدارة (staff_profiles). تواصل مع المسؤول.");
  }
  if (profile.isActive === false) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error("تم تعطيل هذا الحساب. تواصل مع المسؤول لتفعيله.");
  }
  return profile;
}

export async function signOutStaff(): Promise<void> {
  await clearCachedStaffProfile().catch(() => {});
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(`تعذر تسجيل الخروج: ${error.message}`);
  }
}

export async function changeCurrentStaffPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error("إعدادات Supabase غير مضبوطة.");
  }
  if (!newPassword || newPassword.length < 8) {
    throw new Error("يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف.");
  }
  const { data: userRes, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userRes?.user?.email) {
    throw new Error("انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.");
  }

  // Re-authenticate with current password before allowing password change
  const { error: verifyErr } = await supabase.auth.signInWithPassword({
    email: userRes.user.email,
    password: currentPassword,
  });
  if (verifyErr) {
    throw new Error("كلمة المرور الحالية غير صحيحة.");
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (updateErr) {
    throw new Error(`فشل تغيير كلمة المرور: ${updateErr.message}`);
  }
}

export async function getCurrentSession(): Promise<Session | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session;
}

export async function getCurrentAccessToken(): Promise<string | null> {
  const session = await getCurrentSession();
  return session?.access_token || null;
}

export function onAuthStateChange(
  callback: (event: string, session: Session | null) => void
): () => void {
  if (!isSupabaseConfigured) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data.subscription.unsubscribe();
}

/**
 * src/utils/deviceIdentity.ts
 * Single authoritative persistent Device ID generator for the entire app.
 * Uses UUID v4 when available and transparently migrates legacy "aiman_device_id".
 */

export const UNIFIED_DEVICE_ID_KEY = "app_persistent_device_id";
const LEGACY_DEVICE_ID_KEY = "aiman_device_id";

let cachedDeviceId: string | null = null;

function generateDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `dev_${crypto.randomUUID()}`;
  }
  return `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export function getUnifiedDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  if (typeof window === "undefined") return "server_instance";

  try {
    const winId = (window as any).__AIMAN_PERSISTENT_DEVICE_ID;
    if (typeof winId === "string" && winId.trim()) {
      cachedDeviceId = winId.trim();
      return cachedDeviceId;
    }

    let id = localStorage.getItem(UNIFIED_DEVICE_ID_KEY);
    if (!id) {
      // One-time migration from legacy aiClient key
      const legacy = localStorage.getItem(LEGACY_DEVICE_ID_KEY);
      id = legacy && legacy.trim() ? legacy.trim() : generateDeviceId();
      localStorage.setItem(UNIFIED_DEVICE_ID_KEY, id);
    }
    if (localStorage.getItem(LEGACY_DEVICE_ID_KEY)) {
      localStorage.removeItem(LEGACY_DEVICE_ID_KEY);
    }
    cachedDeviceId = id;
    (window as any).__AIMAN_PERSISTENT_DEVICE_ID = id;
    (window as any).__AIMAN_CLIENT_ID = id;
    return id;
  } catch {
    cachedDeviceId = generateDeviceId();
    return cachedDeviceId;
  }
}

export function setUnifiedDeviceId(customId: string): string {
  const cleaned = String(customId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleaned) return getUnifiedDeviceId();

  cachedDeviceId = cleaned;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(UNIFIED_DEVICE_ID_KEY, cleaned);
      localStorage.removeItem(LEGACY_DEVICE_ID_KEY);
    } catch {
      // Ignore storage failures
    }
    (window as any).__AIMAN_PERSISTENT_DEVICE_ID = cleaned;
    (window as any).__AIMAN_CLIENT_ID = cleaned;
  }
  return cleaned;
}

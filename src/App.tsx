import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Student,
  StudentExamRecord,
  PaymentRecord,
  UserAccount,
  GradeName,
  GroupDays,
  TabType,
  PendingWhatsAppMessage,
  PlatformMessage,
} from "./types";
import {
  loadInitialData,
  saveStudentsData,
  saveAttendanceTodayData,
  saveAttendanceAndStudentsBatch,
  saveAttendanceHistoryData,
  saveAttendanceDeletedKey,
  saveClearSessionScansForGrade,
  saveScanLogData,
  savePaymentsData,
  saveGroupPricesData,
  saveUsersData,
  savePendingWhatsAppMessages,
  saveSingleGradeWhatsAppLink,
  markWhatsAppMessageSent,
  markAllWhatsAppMessagesSent,
  deletePendingWhatsAppMessage,
  clearAllPendingWhatsAppMessages,
  subscribeToCloudData,
  subscribeToSyncStatus,
  flushPendingSyncToCloud,
  forceCloudFullRefresh,
  getSyncStatus,
  clearAllSystemData,
  loadLocalData,
  syncDataToCloud,
  saveToLocalStorage,
  purgeTombstoneBarcode,
  autoPushLocalDiskOnStartup,
  pullLatestCloudDataImmediately,
  hydrateFromIndexedDB,
  SyncStatus,
  SystemData,
  checkIsLocalServerHubAvailable,
  getSyncAuthHeaders,
} from "./utils/storage";
import {
  getTodayKey,
  getCurrentMonthKey,
  formatArabicDate,
  formatTimeArabic,
  isStudentPaid,
  getPairedAlternateDateKey,
  checkStudentCompensationForDate,
  computeStudentAttendanceTotals,
  isSameGroupDays,
} from "./utils/helpers";
import {
  subscribeToGroupFinished,
  subscribeToPaymentChanges,
  subscribeToStudentChanges,
  subscribeToExamGradeChanges,
  subscribeToLiveScans,
  subscribeToMultiDevicePing,
  broadcastMultiDevicePong,
  fetchFullDirectoryFromSupabase,
} from "./utils/supabaseClient";
import {
  subscribeToFirebaseLiveScans,
  subscribeToFirebasePayments,
  subscribeToFirebaseGroups,
  subscribeToFirebaseAttendanceStatus,
  subscribeToFirebaseDeletions,
  RealtimeDeletionPayload,
} from "./utils/firebaseRealtime";
import { getPersistentDeviceId, getPersistentDeviceName } from "./utils/deviceClient";
import {
  dualSyncLiveScan,
  dualSyncGroupFinished,
  dualSyncAttendanceStatusChange,
  dualSyncPaymentRecord,
  dualSyncPaymentUpdate,
  dualSyncPaymentDelete,
  dualSyncExamGrade,
  dualSyncStudentSave,
  dualSyncStudentDelete,
  dualSyncAttendanceDelete,
  dualSyncBulkStudents,
} from "./utils/dualSync";
import { useGlobalRealtimeSync } from "./hooks/useGlobalRealtimeSync";
import {
  cloudAddStudent,
  cloudUpdateStudent,
  cloudDeleteStudent,
  cloudBulkImportStudents,
  cloudRecordAttendance,
  cloudFinishGroupAttendance,
  cloudChangeAttendanceStatus,
  cloudDeleteAttendance,
  cloudRecordPayment,
  cloudUpdatePayment,
  cloudDeletePayment,
  cloudRecordExamGrade,
  cloudUpdateGroupPrices,
  cloudUpdateUsers,
  cloudFetchSystemConfigs,
} from "./services/supabaseMutationService";
import { Navbar } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
import { AttendanceScanner } from "./components/AttendanceScanner";
import { AddStudentTab } from "./components/AddStudentTab";
import { DailyAttendanceReport } from "./components/DailyAttendanceReport";
import { CumulativeGradesReport } from "./components/CumulativeGradesReport";
import { PayExpensesTab } from "./components/PayExpensesTab";
import { FinancialsTab } from "./components/FinancialsTab";
import { ExamGradesTab } from "./components/ExamGradesTab";
import { EarlyWarningTab } from "./components/EarlyWarningTab";
import { CertificatesTab } from "./components/CertificatesTab";
import { ExcelIntegrationTab } from "./components/ExcelIntegrationTab";
import { PlatformMessagingTab } from "./components/PlatformMessagingTab";
import { WhatsAppDirectTab } from "./components/WhatsAppDirectTab";
import { ManageStudentsTab } from "./components/ManageStudentsTab";
import { UsersTab } from "./components/UsersTab";
import { SettingsTab } from "./components/SettingsTab";
import { AuthOverlay } from "./components/AuthOverlay";
import {
  getCurrentSession,
  fetchStaffProfileByUserId,
  fetchAllStaffProfiles,
  updateStaffProfile,
  onAuthStateChange,
  signOutStaff,
  changeCurrentStaffPassword,
  loadCachedStaffProfileForOffline,
} from "./utils/auth";
import { PrintPDFModal } from "./components/PrintPDFModal";
import { PrintCardsModal } from "./components/PrintCardsModal";
import { PendingWhatsAppOutboxModal } from "./components/PendingWhatsAppOutboxModal";
import { MultiDeviceSyncModal } from "./components/MultiDeviceSyncModal";
import { BulkHomeworkModal } from "./components/BulkHomeworkModal";
import { HomeworkTrackerTab } from "./components/HomeworkTrackerTab";
import { SyncStatusBar } from "./components/SyncStatusBar";
import {
  subscribeOutboxStatus,
  getOutboxStatusSnapshot,
  enqueueOutboxOperation,
  flushOutbox,
  type SyncStatusSnapshot,
} from "./services/offlineOutbox";
import { pushLiveAttendanceEvent, pushLiveAttendanceBatch } from "./utils/liveEventStream";
import { CheckCircle2, WifiOff, RefreshCw, X, MessageSquare, Send } from "lucide-react";

export default function App() {
  // Real Supabase Auth Session (NO sessionStorage password bypass, NO plaintext passwords)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);

  useEffect(() => {
    try {
      // Remove any legacy fake auth keys
      localStorage.removeItem("center_current_user");
      sessionStorage.removeItem("center_current_user");
    } catch {}

    let active = true;
    const syncSessionUser = async (session: { user?: { id?: string } } | null) => {
      if (!active) return;
      if (!session?.user?.id) {
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const profilePromise = fetchStaffProfileByUserId(session.user.id);
        // On slow networks, don't freeze the app indefinitely when a cached profile exists
        const slowTimer = new Promise<"__SLOW__">((resolve) =>
          setTimeout(() => resolve("__SLOW__"), 5000)
        );
        const raceResult = await Promise.race([profilePromise, slowTimer]);
        if (!active) return;

        let profile: UserAccount | null;
        if (raceResult === "__SLOW__") {
          const cached = await loadCachedStaffProfileForOffline(session.user.id);
          if (active && cached) {
            setCurrentUser(cached);
            setAuthReady(true);
            // Keep verifying against the server in the background
            profilePromise
              .then(async (freshProfile) => {
                if (!active) return;
                if (!freshProfile || freshProfile.isActive === false) {
                  await signOutStaff().catch(() => {});
                  setCurrentUser(null);
                } else {
                  setCurrentUser(freshProfile);
                  if (freshProfile.role === "admin") {
                    fetchAllStaffProfiles()
                      .then((list) => {
                        if (active) setUsersList(list);
                      })
                      .catch(() => {});
                  }
                }
              })
              .catch(() => {});
            return;
          }
          profile = await profilePromise;
        } else {
          profile = raceResult;
        }

        if (!active) return;
        if (!profile || profile.isActive === false) {
          await signOutStaff().catch(() => {});
          setCurrentUser(null);
        } else {
          setCurrentUser(profile);
          if (profile.role === "admin") {
            fetchAllStaffProfiles()
              .then((list) => {
                if (active) setUsersList(list);
              })
              .catch((err) => {
                console.error("[Auth] Failed to load staff profiles:", err);
              });
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || err || "");
        const isOfflineError =
          (typeof navigator !== "undefined" && !navigator.onLine) ||
          err instanceof TypeError ||
          msg.includes("Failed to fetch") ||
          msg.includes("NetworkError") ||
          msg.includes("Load failed");
        if (isOfflineError && session?.user?.id) {
          const cached = await loadCachedStaffProfileForOffline(session.user.id);
          if (active && cached) {
            setCurrentUser(cached);
            return;
          }
        }
        console.error("[Auth] Session profile verification error:", err);
        if (active) setCurrentUser(null);
      } finally {
        if (active) setAuthReady(true);
      }
    };

    getCurrentSession().then(syncSessionUser).catch(() => {
      if (active) setAuthReady(true);
    });
    const unsubscribe = onAuthStateChange((_event, session) => {
      syncSessionUser(session);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  const [activeTab, setActiveTab] = useState<TabType>("attendance-scan");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    isOnline: true,
    isSyncing: false,
    hasPendingSync: false,
    lastSyncTime: null,
  });
  const [syncBanner, setSyncBanner] = useState<{
    show: boolean;
    type: "online-synced" | "offline-mode";
    message: string;
  } | null>(null);
  const [outboxStatus, setOutboxStatus] = useState<SyncStatusSnapshot>(() => getOutboxStatusSnapshot());
  const [isOutboxModalOpen, setIsOutboxModalOpen] = useState(false);

  useEffect(() => {
    const unsubscribeOutbox = subscribeOutboxStatus((snapshot) => {
      setOutboxStatus(snapshot);
    });
    return () => {
      unsubscribeOutbox();
    };
  }, []);

  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  // Dedicated per-tab isolated scroll positions
  const mainScrollRef = useRef<HTMLElement>(null);
  const tabScrollPositions = useRef<Record<string, number>>({});

  // Tab switcher that saves scroll position and preserves sidebar state
  const handleSelectTab = useCallback((tab: TabType) => {
    if (mainScrollRef.current) {
      tabScrollPositions.current[activeTab] = mainScrollRef.current.scrollTop;
    }
    setActiveTab(tab);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = tabScrollPositions.current[tab] || 0;
    }
  }, [activeTab]);

  const [activeSessionSlotId, setActiveSessionSlotId] = useState<string>("auto");
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("app_theme");
      if (saved === "light" || saved === "dark") return saved;
    }
    return "dark";
  });
  const [isCardsModalOpen, setIsCardsModalOpen] = useState(false);
  const [isMultiDeviceSyncModalOpen, setIsMultiDeviceSyncModalOpen] = useState(false);
  const [isBulkHomeworkModalOpen, setIsBulkHomeworkModalOpen] = useState(false);

  // Sync theme to root DOM and localStorage
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
      document.body.setAttribute("data-theme", theme);
      if (theme === "light") {
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
        document.body.classList.remove("dark");
        document.body.classList.add("light");
      } else {
        document.documentElement.classList.remove("light");
        document.documentElement.classList.add("dark");
        document.body.classList.remove("light");
        document.body.classList.add("dark");
      }
      localStorage.setItem("app_theme", theme);
    }
  }, [theme]);

  // Core Datasets loaded once on 0ms initial render
  const initialBootDataRef = useRef<SystemData | null>(null);
  if (!initialBootDataRef.current) {
    initialBootDataRef.current = loadInitialData();
  }
  const initialBootData = initialBootDataRef.current;

  const [students, setStudents] = useState<Student[]>(() => initialBootData.students || []);
  const [attendanceToday, setAttendanceToday] = useState<Record<string, string>>(() => initialBootData.attendanceToday || {});
  const [attendanceHistory, setAttendanceHistory] = useState<Record<string, Record<string, string>>>(() => initialBootData.attendanceHistory || {});
  const [scanLogOrder, setScanLogOrder] = useState<string[]>(() => initialBootData.scanLogOrder || []);
  const [scanLogTimes, setScanLogTimes] = useState<Record<string, string>>(() => initialBootData.scanLogTimes || {});
  const [payments, setPayments] = useState<Record<string, Record<string, PaymentRecord>>>(() => initialBootData.payments || {});
  const [groupPrices, setGroupPrices] = useState<Record<GradeName, number>>(() => initialBootData.groupPrices || ({} as Record<GradeName, number>));
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [platformMessages, setPlatformMessages] = useState<PlatformMessage[]>(() => initialBootData.platformMessages || []);
  const [pendingWhatsAppMessages, setPendingWhatsAppMessages] = useState<PendingWhatsAppMessage[]>(() => initialBootData.pendingWhatsAppMessages || []);
  const [gradeWhatsAppLinks, setGradeWhatsAppLinks] = useState<Record<string, string>>(() => initialBootData.gradeWhatsAppLinks || {});
  const [isWhatsAppOutboxOpen, setIsWhatsAppOutboxOpen] = useState<boolean>(false);

  // Print PDF Modal State
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    type: "attendance" | "exams" | "all" | "unpaid";
    targetDate?: string;
    targetAttendanceMap?: Record<string, string>;
  }>({
    open: false,
    type: "all",
  });

  // 1. Initial Local Data Load (Instant Speed 0ms) + Guaranteed Auto-Push of Local Disk Data to Cloud
  useEffect(() => {
    const data = initialBootDataRef.current;
    if (data?.activeSessionSlotId) {
      setActiveSessionSlotId(data.activeSessionSlotId);
    }

    // Restore full historical snapshot from IndexedDB if localStorage was capped by quota
    hydrateFromIndexedDB().catch(() => {});

    // Automatically send whatever was saved on local disk to Cloud if pending
    autoPushLocalDiskOnStartup().catch(() => {});
  }, []);

  // Fetch authoritative Supabase directory, scanner queue & authenticated hub state once staff login is ready
  useEffect(() => {
    if (!currentUser?.id) return;
    pullLatestCloudDataImmediately(true).catch(() => {});
    cloudFetchSystemConfigs().then((configs) => {
      if (configs.groupPrices && Object.keys(configs.groupPrices).length > 0) {
        setGroupPrices(configs.groupPrices);
      }
    }).catch(() => {});
    fetchFullDirectoryFromSupabase()
      .then((res) => {
        if (!res || !Array.isArray(res.students)) return;
        const authoritativeList = res.students as Student[];
        setStudents(authoritativeList);
        appStudentsRef.current = authoritativeList;
        saveStudentsData(authoritativeList);
        if (res.attendanceToday && Object.keys(res.attendanceToday).length > 0) {
          setAttendanceToday((prev) => {
            const next = { ...prev, ...res.attendanceToday };
            attendanceTodayRef.current = next;
            return next;
          });
        }
        if (res.payments && Object.keys(res.payments).length > 0) {
          setPayments((prev) => {
            const nextPayments = { ...prev };
            for (const [m, recs] of Object.entries(res.payments)) {
              nextPayments[m] = { ...(nextPayments[m] || {}), ...recs };
            }
            paymentsRef.current = nextPayments;
            return nextPayments;
          });
        }
        if (res.attendanceHistory && Object.keys(res.attendanceHistory).length > 0) {
          const today = getTodayKey();
          const cleanHistory = { ...res.attendanceHistory };
          for (const d of Object.keys(cleanHistory)) {
            if (d > today) delete cleanHistory[d];
          }
          setAttendanceHistory(cleanHistory);
          attendanceHistoryRef.current = cleanHistory;
        }
        if (res.groupPrices && Object.keys(res.groupPrices).length > 0) {
          setGroupPrices(res.groupPrices as any);
        }
        if (Array.isArray(res.scanLogOrder) && res.scanLogOrder.length > 0) {
          const clearedMap = clearedScanBarcodesRef.current || {};
          const incomingTimes = res.scanLogTimes || {};
          const mergedTimes = { ...scanLogTimesRef.current };
          for (const [b, iso] of Object.entries(incomingTimes)) {
            if (!iso) continue;
            const existingIso = mergedTimes[b];
            if (!existingIso || new Date(iso).getTime() >= new Date(existingIso).getTime()) {
              mergedTimes[b] = iso;
            }
          }
          const isAllowedInQueue = (rawB: string) => {
            const cleanB = String(rawB).trim();
            if (!cleanB) return false;
            const clearedAt = clearedMap[cleanB];
            if (!clearedAt) return true;
            const tIso = mergedTimes[cleanB];
            const tMs = tIso ? new Date(tIso).getTime() : 0;
            if (!tMs || isNaN(tMs)) return false;
            return tMs > clearedAt + 2000;
          };
          const mergedOrder = Array.from(
            new Set([...scanLogOrderRef.current, ...res.scanLogOrder.map((b) => String(b).trim())])
          ).filter(isAllowedInQueue);

          scanLogTimesRef.current = mergedTimes;
          scanLogOrderRef.current = mergedOrder;
          setScanLogTimes(mergedTimes);
          setScanLogOrder(mergedOrder);
        }
      })
      .catch(() => {});
  }, [currentUser?.id]);

  // 2. Subscribe to sync status & offline/online events
  useEffect(() => {
    const unsubscribeSync = subscribeToSyncStatus((status) => {
      setSyncStatus(status);
    });

    const handleSyncCompleted = (e?: Event) => {
      const customEvent = e as CustomEvent<any>;
      const isWiped = customEvent?.detail?.wipedLocalStorage;
      setSyncBanner({
        show: true,
        type: "online-synced",
        message: isWiped
          ? "☁️ تم حفظ وتسجيل كافة التعديلات على السحابة (Firebase) ومسح الذاكرة المحلية للجهاز بنجاح!"
          : "تم الاتصال بالسحابة وتأكيد حفظ البيانات بنجاح!",
      });
      setTimeout(() => {
        setSyncBanner(null);
      }, 5000);
    };

    const handleOffline = () => {
      setSyncBanner({
        show: true,
        type: "offline-mode",
        message: "⚠️ أنت الآن في وضع الأوفلاين (بدون نت) - يتم الحفظ مؤقتاً على الذاكرة المحلية، وسيتم رفع التعديلات للسحابة ومسحها فور عودة الإنترنت.",
      });
    };

    const handleOnline = () => {
      setSyncBanner({
        show: true,
        type: "online-synced",
        message: "⚡ تم استعادة الاتصال بالإنترنت - جاري رفع التعديلات فوراً للسحابة ومسحها من الذاكرة المحلية...",
      });
    };

    const handleQueueUpdated = () => {
      const local = loadInitialData();
      setPendingWhatsAppMessages(local.pendingWhatsAppMessages || []);
    };

    const handlePlatformMessagesUpdated = () => {
      const local = loadInitialData();
      setPlatformMessages(local.platformMessages || []);
    };

    window.addEventListener("cloud-sync-completed", handleSyncCompleted);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    window.addEventListener("whatsapp-queue-updated", handleQueueUpdated);
    window.addEventListener("platform-messages-updated", handlePlatformMessagesUpdated);

    return () => {
      unsubscribeSync();
      window.removeEventListener("cloud-sync-completed", handleSyncCompleted);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("whatsapp-queue-updated", handleQueueUpdated);
      window.removeEventListener("platform-messages-updated", handlePlatformMessagesUpdated);
    };
  }, []);

  // 3. Real-time Firebase Sync in background
  useEffect(() => {
    const unsubscribe = subscribeToCloudData(
      (cloudData) => {
        if (cloudData) {
          if (Array.isArray(cloudData.students)) {
            const localDel = new Set((loadLocalData().deletedBarcodes || []).map((b) => String(b).trim()));
            const remoteDel = new Set((cloudData.deletedBarcodes || []).map((b) => String(b).trim()));
            const allDel = new Set([...localDel, ...remoteDel]);

            setStudents((prev) => {
              // Never resurrect deleted students
              const cleanPrev = prev.filter((s) => !allDel.has(String(s.barcode).trim()));
              const prevBarcodes = new Set(cleanPrev.map((s) => String(s.barcode).trim()));

              // Only accept cloud students if not deleted and not already existing
              const toAdd = cloudData.students!.filter(
                (cs) => cs && cs.barcode && !allDel.has(String(cs.barcode).trim()) && !prevBarcodes.has(String(cs.barcode).trim())
              );

              if (toAdd.length === 0 && cleanPrev.length === prev.length) {
                return prev;
              }
              const next = [...cleanPrev, ...toAdd];
              appStudentsRef.current = next;
              return next;
            });
          }
          if (cloudData.attendanceToday) {
            setAttendanceToday((prev) => {
              const merged = { ...cloudData.attendanceToday, ...prev };
              for (const [b, st] of Object.entries(cloudData.attendanceToday!)) {
                if (st === "حضور" || st === "تأخير") merged[b] = st;
              }
              attendanceTodayRef.current = merged;
              return merged;
            });
          }
          if (cloudData.attendanceHistory) {
            setAttendanceHistory((prev) => {
              const merged = { ...prev };
              for (const [dKey, dayMap] of Object.entries(cloudData.attendanceHistory!)) {
                merged[dKey] = { ...(merged[dKey] || {}), ...(dayMap || {}) };
              }
              attendanceHistoryRef.current = merged;
              return merged;
            });
          }
          if (cloudData.clearedScanBarcodes && typeof cloudData.clearedScanBarcodes === "object") {
            const mergedCleared = { ...clearedScanBarcodesRef.current };
            for (const [b, ts] of Object.entries(cloudData.clearedScanBarcodes)) {
              const cleanB = String(b).trim();
              const tsNum = typeof ts === "number" ? ts : Number(ts) || 0;
              if (cleanB && tsNum > 0) {
                mergedCleared[cleanB] = Math.max(mergedCleared[cleanB] || 0, tsNum);
              }
            }
            clearedScanBarcodesRef.current = mergedCleared;
          }
          if (Array.isArray(cloudData.scanLogOrder)) {
            const timesForFilter = { ...(cloudData.scanLogTimes || {}), ...(scanLogTimesRef.current || {}) };
            const clearedMap = clearedScanBarcodesRef.current;
            setScanLogOrder((prev) => {
              const combined = Array.from(new Set([...cloudData.scanLogOrder!, ...prev])).filter((b) => {
                const cleanB = String(b).trim();
                const clearedAt = clearedMap[cleanB];
                if (!clearedAt) return true;
                const tIso = timesForFilter[cleanB];
                const tMs = tIso ? new Date(tIso).getTime() : 0;
                if (!tMs || isNaN(tMs)) return false;
                return tMs > clearedAt;
              });
              scanLogOrderRef.current = combined;
              return combined;
            });
          }
          if (cloudData.scanLogTimes) {
            setScanLogTimes((prev) => {
              const combined = { ...(cloudData.scanLogTimes || {}), ...prev };
              scanLogTimesRef.current = combined;
              return combined;
            });
          }
          if (cloudData.payments) setPayments(cloudData.payments);
          if (cloudData.groupPrices) setGroupPrices(cloudData.groupPrices);
          if (cloudData.platformMessages) setPlatformMessages(cloudData.platformMessages);
          if (cloudData.pendingWhatsAppMessages) setPendingWhatsAppMessages(cloudData.pendingWhatsAppMessages);
          if (cloudData.gradeWhatsAppLinks) setGradeWhatsAppLinks(cloudData.gradeWhatsAppLinks);
          if (cloudData.activeSessionSlotId) setActiveSessionSlotId(cloudData.activeSessionSlotId);
        }
      },
      () => {
        // Ignored in offline fallback
      }
    );

    const handleLocalBroadcast = (e: Event) => {
      const customEvent = e as CustomEvent<any>;
      if (customEvent.detail) {
        // Prevent infinite re-render loop on mutations initiated within the same window
        if (customEvent.detail._originLocal) {
          return;
        }
        const d = customEvent.detail;
        if (Array.isArray(d.students)) {
          const localDel = new Set((loadLocalData().deletedBarcodes || []).map((b) => String(b).trim()));
          const remoteDel = new Set((d.deletedBarcodes || []).map((b) => String(b).trim()));
          const allDel = new Set([...localDel, ...remoteDel]);

          setStudents((prev) => {
            const cleanPrev = prev.filter((s) => !allDel.has(String(s.barcode).trim()));
            const prevMap = new Map<string, Student>();
            cleanPrev.forEach((s) => prevMap.set(String(s.barcode).trim(), s));

            d.students.forEach((remoteS: any) => {
              if (!remoteS || !remoteS.barcode) return;
              const cleanB = String(remoteS.barcode).trim();
              if (allDel.has(cleanB)) return;
              const existing = prevMap.get(cleanB);
              if (!existing) {
                prevMap.set(cleanB, remoteS);
              } else {
                // Merge student details so edits to existing students propagate seamlessly
                prevMap.set(cleanB, {
                  ...existing,
                  ...remoteS,
                  totalExamScores: (remoteS.totalExamScores?.length || 0) >= (existing.totalExamScores?.length || 0)
                    ? remoteS.totalExamScores
                    : existing.totalExamScores,
                  examHistory: (remoteS.examHistory?.length || 0) >= (existing.examHistory?.length || 0)
                    ? remoteS.examHistory
                    : existing.examHistory,
                });
              }
            });

            const next = Array.from(prevMap.values());
            appStudentsRef.current = next;
            return next;
          });
        }
        if (d.attendanceToday) {
          setAttendanceToday((prev) => {
            const merged = { ...d.attendanceToday, ...prev };
            for (const [b, st] of Object.entries(d.attendanceToday)) {
              if (st === "حضور" || st === "تأخير") merged[b] = st as string;
            }
            attendanceTodayRef.current = merged;
            return merged;
          });
        }
        if (d.attendanceHistory) {
          setAttendanceHistory((prev) => {
            const merged = { ...prev };
            for (const [dKey, dayMap] of Object.entries(d.attendanceHistory)) {
              merged[dKey] = { ...(merged[dKey] || {}), ...(dayMap as any || {}) };
            }
            attendanceHistoryRef.current = merged;
            return merged;
          });
        }
        if (d.clearedScanBarcodes && typeof d.clearedScanBarcodes === "object") {
          const mergedCleared = { ...clearedScanBarcodesRef.current };
          for (const [b, ts] of Object.entries(d.clearedScanBarcodes)) {
            const cleanB = String(b).trim();
            const tsNum = typeof ts === "number" ? ts : Number(ts) || 0;
            if (cleanB && tsNum > 0) {
              mergedCleared[cleanB] = Math.max(mergedCleared[cleanB] || 0, tsNum);
            }
          }
          clearedScanBarcodesRef.current = mergedCleared;
        }
        if (Array.isArray(d.scanLogOrder)) {
          const timesForFilter = { ...(d.scanLogTimes || {}), ...(scanLogTimesRef.current || {}) };
          const clearedMap = clearedScanBarcodesRef.current;
          setScanLogOrder((prev) => {
            const combined = Array.from(new Set([...d.scanLogOrder, ...prev])).filter((b) => {
              const cleanB = String(b).trim();
              const clearedAt = clearedMap[cleanB];
              if (!clearedAt) return true;
              const tIso = timesForFilter[cleanB];
              const tMs = tIso ? new Date(tIso).getTime() : 0;
              if (!tMs || isNaN(tMs)) return false;
              return tMs > clearedAt;
            });
            scanLogOrderRef.current = combined;
            return combined;
          });
        }
        if (d.scanLogTimes) {
          setScanLogTimes((prev) => {
            const combined = { ...(d.scanLogTimes || {}), ...prev };
            scanLogTimesRef.current = combined;
            return combined;
          });
        }
        if (d.payments) setPayments(d.payments);
        if (d.groupPrices) setGroupPrices(d.groupPrices);
        if (d.platformMessages) setPlatformMessages(d.platformMessages);
        if (d.pendingWhatsAppMessages) setPendingWhatsAppMessages(d.pendingWhatsAppMessages);
        if (d.gradeWhatsAppLinks) setGradeWhatsAppLinks(d.gradeWhatsAppLinks);
        if (d.activeSessionSlotId) setActiveSessionSlotId(d.activeSessionSlotId);
      }
    };

    window.addEventListener("center-data-updated", handleLocalBroadcast);

    return () => {
      unsubscribe();
      window.removeEventListener("center-data-updated", handleLocalBroadcast);
    };
  }, []);

  // Manual Trigger for Cloud Sync
  const handleManualSync = async () => {
    const result = await forceCloudFullRefresh();
    if (result.success) {
      setSyncBanner({
        show: true,
        type: "online-synced",
        message: result.message,
      });
      setTimeout(() => setSyncBanner(null), 4000);
    } else {
      setSyncBanner({
        show: true,
        type: "offline-mode",
        message: result.message,
      });
      setTimeout(() => setSyncBanner(null), 6000);
    }
  };

  // Synchronous references for rock-solid concurrency during high-speed scanning (100 students / 5 min)
  const appStudentsRef = useRef(students);
  appStudentsRef.current = students;
  const attendanceTodayRef = useRef(attendanceToday);
  attendanceTodayRef.current = attendanceToday;
  const attendanceHistoryRef = useRef(attendanceHistory);
  attendanceHistoryRef.current = attendanceHistory;
  const scanLogOrderRef = useRef(scanLogOrder);
  scanLogOrderRef.current = scanLogOrder;
  const scanLogTimesRef = useRef(scanLogTimes);
  scanLogTimesRef.current = scanLogTimes;
  const clearedScanBarcodesRef = useRef<Record<string, number>>(initialBootData.clearedScanBarcodes || {});
  const paymentsRef = useRef(payments);
  paymentsRef.current = payments;

  // ⚡ Universal Supabase Realtime CDC Mirroring Engine: Listens to all Postgres changes
  const handleRealtimeSyncNotice = useCallback((notice: { message: string; type?: "online-synced" | "offline-mode" }) => {
    setSyncBanner({
      show: true,
      type: notice.type || "online-synced",
      message: notice.message,
    });
    setTimeout(() => setSyncBanner(null), 4500);
  }, []);

  const globalRealtimeStatus = useGlobalRealtimeSync({
    setStudents,
    appStudentsRef,
    setAttendanceToday,
    attendanceTodayRef,
    setAttendanceHistory,
    attendanceHistoryRef,
    setScanLogOrder,
    scanLogOrderRef,
    setScanLogTimes,
    scanLogTimesRef,
    clearedScanBarcodesRef,
    setPayments,
    paymentsRef,
    setGroupPrices,
    setUsersList,
    onSyncNotice: handleRealtimeSyncNotice,
  });

  // ⚡ Central Supabase Realtime Hub: Listen to Group Finalization, Payments, and Students across all devices (<20ms)
  useEffect(() => {
    // Deduplication tracker across Supabase WebSocket & Firebase Realtime Database
    const recentHandledEvents = new Map<string, number>();
    const isRecentlyProcessed = (key: string, windowMs: number = 2500): boolean => {
      const now = Date.now();
      const last = recentHandledEvents.get(key);
      if (last && now - last < windowMs) return true;
      recentHandledEvents.set(key, now);
      return false;
    };

    const handleIncomingGroupFinished = (payload: any) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId === currentDevId) return;
      const dedupeKey = `group_${payload.dateKey}_${payload.grade}_${payload.days}`;
      if (isRecentlyProcessed(dedupeKey)) return;

      setSyncBanner({
        show: true,
        type: "online-synced",
        message: `⚡ تم إنهاء وتثبيت حضور مجموعة (${payload.grade} - ${payload.days}) بواسطة (${payload.finishedBy || "الماسح"})!`,
      });
      setTimeout(() => setSyncBanner(null), 5000);

      const todayKey = getTodayKey();
      if (payload.dateKey === todayKey) {
        setAttendanceToday((prev) => {
          const next = { ...prev };
          payload.absentBarcodes.forEach((b: string) => (next[b] = "غائب"));
          payload.lateBarcodes.forEach((b: string) => (next[b] = "تأخير"));
          payload.presentBarcodes.forEach((b: string) => (next[b] = "حضور"));
          attendanceTodayRef.current = next;
          return next;
        });
      }

      setAttendanceHistory((prev) => {
        const dayMap = { ...(prev[payload.dateKey] || {}) };
        payload.absentBarcodes.forEach((b: string) => (dayMap[b] = "غائب"));
        payload.lateBarcodes.forEach((b: string) => (dayMap[b] = "تأخير"));
        payload.presentBarcodes.forEach((b: string) => (dayMap[b] = "حضور"));
        const nextHist = { ...prev, [payload.dateKey]: dayMap };
        attendanceHistoryRef.current = nextHist;
        return nextHist;
      });
    };

    const unsubGroup = subscribeToGroupFinished(handleIncomingGroupFinished);
    const unsubFbGroup = subscribeToFirebaseGroups(handleIncomingGroupFinished);

    const handleIncomingPaymentChange = (payload: any) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId === currentDevId) return;
      const dedupeKey = `pay_${payload.monthKey}_${payload.barcode}_${payload.action}`;
      if (isRecentlyProcessed(dedupeKey)) return;

      setSyncBanner({
        show: true,
        type: "online-synced",
        message: `⚡ تحديث مالي فوري: تم ${payload.action === "delete" ? "حذف سداد" : "تسجيل سداد"} شهر (${payload.monthKey}) للطالب (${payload.barcode})!`,
      });
      setTimeout(() => setSyncBanner(null), 4000);

      setPayments((prev) => {
        const updated = { ...prev };
        if (payload.action === "delete") {
          if (updated[payload.monthKey]) {
            const m = { ...updated[payload.monthKey] };
            delete m[payload.barcode];
            updated[payload.monthKey] = m;
          }
        } else {
          const m = { ...(updated[payload.monthKey] || {}) };
          m[payload.barcode] = {
            barcode: payload.barcode,
            month: payload.monthKey,
            monthKey: payload.monthKey,
            amount: payload.amount,
            date: payload.date,
            time: payload.time,
            note: payload.note,
            recordedBy: payload.recordedBy,
          };
          updated[payload.monthKey] = m;
        }
        paymentsRef.current = updated;
        savePaymentsData(updated);
        return updated;
      });
    };

    const unsubPayment = subscribeToPaymentChanges(handleIncomingPaymentChange);
    const unsubFbPayment = subscribeToFirebasePayments(handleIncomingPaymentChange);

    const unsubStudent = subscribeToStudentChanges((payload) => {
      if (payload.action === "add" && payload.studentData) {
        setStudents((prev) => {
          if (prev.some((s) => s.barcode === payload.barcode)) return prev;
          const next = [payload.studentData, ...prev];
          appStudentsRef.current = next;
          saveStudentsData(next);
          return next;
        });
      } else if (payload.action === "update" && payload.studentData) {
        setStudents((prev) => {
          const next = prev.map((s) => (s.barcode === payload.barcode ? payload.studentData : s));
          appStudentsRef.current = next;
          saveStudentsData(next);
          return next;
        });
      } else if (payload.action === "delete") {
        setStudents((prev) => {
          const next = prev.filter((s) => s.barcode !== payload.barcode);
          appStudentsRef.current = next;
          saveStudentsData(next, payload.barcode);
          return next;
        });
      }
    });

    const unsubExamGrade = subscribeToExamGradeChanges((payload) => {
      setStudents((prev) => {
        const next = prev.map((s) => {
          if (s.barcode === payload.barcode) {
            const pct = payload.percentage;
            const scoreFormatted = `${payload.score}/${payload.maxScore} (${pct}%)`;
            const pointsBonus = pct === 100 ? 20 : pct >= 90 ? 10 : pct >= 75 ? 5 : 0;
            
            const newExamRec = {
              id: `exam_${s.barcode}_${Date.now()}`,
              examTitle: payload.examTitle,
              date: payload.dateKey || getTodayKey(),
              score: payload.score,
              maxScore: payload.maxScore,
              percentage: pct,
            };
            const currentHistory = Array.isArray(s.examHistory) ? [...s.examHistory] : [];
            const existingIdx = currentHistory.findIndex((e) => e.examTitle === payload.examTitle);
            if (existingIdx >= 0) {
              currentHistory[existingIdx] = newExamRec;
            } else {
              currentHistory.push(newExamRec);
            }
            const scores = currentHistory.map((e) => e.percentage);

            return {
              ...s,
              lastExamTitle: payload.examTitle,
              lastExamScore: scoreFormatted,
              totalExamScores: scores,
              examHistory: currentHistory,
              points: 0,
            };
          }
          return s;
        });
        appStudentsRef.current = next;
        return next;
      });
    });

    const currentDevId = getPersistentDeviceId();
    const currentDevName = getPersistentDeviceName();

    // ⚡ Instant Multi-Device Live Scan Reception (Dual Supabase WebSocket + Firebase RTDB)
    const handleIncomingLiveScan = (payload: any) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId === currentDevId) {
        return;
      }

      const b = String(payload.barcode).trim();
      const dedupeKey = `scan_${b}_${payload.status}`;
      if (isRecentlyProcessed(dedupeKey)) {
        return;
      }

      const status = payload.status === "تأخير" ? "تأخير" : "حضور";
      const timeIso = payload.timeIso || new Date().toISOString();
      const dateKey = getTodayKey();

      setAttendanceToday((prev) => {
        const next = { ...prev, [b]: status };
        attendanceTodayRef.current = next;
        return next;
      });
      setAttendanceHistory((prev) => {
        const dayMap = { ...(prev[dateKey] || {}) };
        dayMap[b] = status;
        const next = { ...prev, [dateKey]: dayMap };
        attendanceHistoryRef.current = next;
        return next;
      });
      setScanLogOrder((prev) => (prev.includes(b) ? prev : [b, ...prev]));
      setScanLogTimes((prev) => ({ ...prev, [b]: timeIso }));

      setStudents((prev) => {
        const nextHistory = {
          ...(attendanceHistoryRef.current || {}),
          [dateKey]: {
            ...((attendanceHistoryRef.current || {})[dateKey] || {}),
            [b]: status,
          },
        };
        const totals = computeStudentAttendanceTotals(b, nextHistory);
        const next = prev.map((s) =>
          s.barcode === b
            ? {
                ...s,
                totalAttendanceDays: totals.totalAttended,
                totalAbsentDays: totals.absent,
              }
            : s
        );
        appStudentsRef.current = next;
        return next;
      });

      // Persist to local storage so subsequent scans from this device already include this scan
      try {
        const local = loadLocalData();
        const updatedLocal = {
          ...local,
          attendanceToday: { ...(local.attendanceToday || {}), [b]: status },
          attendanceHistory: {
            ...(local.attendanceHistory || {}),
            [dateKey]: { ...((local.attendanceHistory || {})[dateKey] || {}), [b]: status },
          },
          scanLogOrder: (local.scanLogOrder || []).includes(b) ? local.scanLogOrder : [b, ...(local.scanLogOrder || [])],
          scanLogTimes: { ...(local.scanLogTimes || {}), [b]: timeIso },
        };
        saveToLocalStorage(updatedLocal, false);
      } catch {}

      setSyncBanner({
        show: true,
        type: "online-synced",
        message: `⚡ مسح لحظي من (${payload.scannedBy || "جهاز مساعد"}): تم تسجيل ${status} للطالب (${payload.name}) في تمام (${payload.timeDisplay || "الآن"})!`,
      });
      setTimeout(() => setSyncBanner(null), 4500);
    };

    const unsubLiveScan = subscribeToLiveScans(handleIncomingLiveScan);
    const unsubFbLiveScan = subscribeToFirebaseLiveScans(handleIncomingLiveScan);

    const unsubFbAttendanceStatus = subscribeToFirebaseAttendanceStatus((payload) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId === currentDevId) return;
      const b = String(payload.barcode).trim();
      const st = payload.status === "تأخير" ? "تأخير" : payload.status === "حضور" ? "حضور" : "غياب";
      setAttendanceToday((prev) => {
        const next = { ...prev, [b]: st };
        attendanceTodayRef.current = next;
        return next;
      });
      if (payload.dateKey) {
        setAttendanceHistory((prev) => {
          const dayMap = { ...(prev[payload.dateKey] || {}) };
          dayMap[b] = st === "غياب" ? "غائب" : st;
          const next = { ...prev, [payload.dateKey]: dayMap };
          attendanceHistoryRef.current = next;
          return next;
        });
      }
    });

    // ⚡ Real-Time Cross-Device Record Deletion Listener (Firebase Realtime Database)
    // Instantly removes deleted Students, Payments, and Attendance records from DOM/State without page refresh
    const handleIncomingFirebaseDeletion = (payload: RealtimeDeletionPayload) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId === currentDevId) return;
      const b = String(payload.barcode).trim();
      const dedupeKey = `del_${payload.type}_${b}_${payload.monthKey || ""}_${payload.dateKey || ""}`;
      if (isRecentlyProcessed(dedupeKey)) return;

      if (payload.type === "student") {
        setStudents((prev) => {
          const next = prev.filter((s) => String(s.barcode).trim() !== b);
          appStudentsRef.current = next;
          saveStudentsData(next, b);
          return next;
        });
        setAttendanceToday((prev) => {
          if (!prev[b]) return prev;
          const next = { ...prev };
          delete next[b];
          attendanceTodayRef.current = next;
          return next;
        });
        setScanLogOrder((prev) => prev.filter((code) => code !== b));
        setSyncBanner({
          show: true,
          type: "online-synced",
          message: `🗑️ مزامنة فورية: تم حذف الطالب (${b}) من جهاز آخر!`,
        });
        setTimeout(() => setSyncBanner(null), 4000);
      } else if (payload.type === "payment" && payload.monthKey) {
        setPayments((prev) => {
          if (!prev[payload.monthKey!] || !prev[payload.monthKey!][b]) return prev;
          const updated = { ...prev };
          const m = { ...updated[payload.monthKey!] };
          delete m[b];
          updated[payload.monthKey!] = m;
          paymentsRef.current = updated;
          savePaymentsData(updated, `${payload.monthKey}_${b}`);
          return updated;
        });
        setSyncBanner({
          show: true,
          type: "online-synced",
          message: `🗑️ مزامنة فورية: تم حذف سداد شهر (${payload.monthKey}) للطالب (${b}) من جهاز آخر!`,
        });
        setTimeout(() => setSyncBanner(null), 4000);
      } else if (payload.type === "attendance") {
        const dKey = payload.dateKey || getTodayKey();
        setAttendanceToday((prev) => {
          if (!prev[b]) return prev;
          const next = { ...prev };
          delete next[b];
          attendanceTodayRef.current = next;
          return next;
        });
        setAttendanceHistory((prev) => {
          if (!prev[dKey] || !prev[dKey][b]) return prev;
          const next = { ...prev };
          const dayMap = { ...next[dKey] };
          delete dayMap[b];
          next[dKey] = dayMap;
          attendanceHistoryRef.current = next;
          return next;
        });
        setScanLogOrder((prev) => prev.filter((code) => code !== b));
        saveAttendanceDeletedKey(b, dKey);
        setSyncBanner({
          show: true,
          type: "online-synced",
          message: `🗑️ مزامنة فورية: تم حذف تسجيل الحضور للطالب (${b}) من جهاز آخر!`,
        });
        setTimeout(() => setSyncBanner(null), 4000);
      }
    };

    const unsubFbDeletion = subscribeToFirebaseDeletions(handleIncomingFirebaseDeletion);

    // ⚡ Local & SSE Record Deletion Bridge
    const onRealtimeRecordDeleted = (e: Event) => {
      const customEvent = e as CustomEvent<any>;
      if (customEvent.detail) {
        const d = customEvent.detail;
        handleIncomingFirebaseDeletion({
          type: (d.recordType || d.type) as any,
          barcode: d.barcode,
          monthKey: d.monthKey,
          dateKey: d.dateKey,
          id: d.id,
          sourceDeviceId: d.sourceDeviceId,
          timestamp: d.timestamp || Date.now(),
        });
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("realtime-record-deleted", onRealtimeRecordDeleted);
    }

    // ⚡ Multi-Device Diagnostic Ping Responder
    const unsubPing = subscribeToMultiDevicePing((payload) => {
      if (payload.sourceDeviceId && payload.sourceDeviceId !== currentDevId) {
        broadcastMultiDevicePong({
          pingId: payload.pingId,
          targetDeviceId: payload.sourceDeviceId,
          responderDeviceId: currentDevId,
          responderDeviceName: currentDevName,
          timestamp: Date.now(),
        });
      }
    });

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("realtime-record-deleted", onRealtimeRecordDeleted);
      }
      unsubGroup();
      unsubFbGroup();
      unsubPayment();
      unsubFbPayment();
      unsubStudent();
      unsubExamGrade();
      unsubLiveScan();
      unsubFbLiveScan();
      unsubFbAttendanceStatus();
      unsubFbDeletion();
      unsubPing();
    };
  }, []);

  // Handler: Scan Attendance Record with strict Cloud-First commit and 0ms race-condition-free ref updates
  const handleRecordAttendance = useCallback(async (
    barcode: string,
    status: "حضور" | "تأخير",
    timeIso: string,
    student: Student
  ) => {
    const cleanBarcode = String(barcode).trim();
    if (!cleanBarcode) return;

    const todayKey = getTodayKey();

    try {
      // 1. Check prior status before updating state
      const priorStatus = attendanceTodayRef.current[cleanBarcode];
      const fullStudent =
        (appStudentsRef.current || students).find(
          (s) => String(s.barcode).trim() === cleanBarcode
        ) || student;

      // 2. Optimistic UI Update: Immediately update state in 0ms (zero input lag)
      if (clearedScanBarcodesRef.current[cleanBarcode]) {
        const nextCleared = { ...clearedScanBarcodesRef.current };
        delete nextCleared[cleanBarcode];
        clearedScanBarcodesRef.current = nextCleared;
      }
      if (!scanLogOrderRef.current.includes(cleanBarcode)) {
        scanLogOrderRef.current = [cleanBarcode, ...scanLogOrderRef.current];
      }
      scanLogTimesRef.current = {
        ...scanLogTimesRef.current,
        [cleanBarcode]: timeIso,
      };
      attendanceTodayRef.current = {
        ...attendanceTodayRef.current,
        [cleanBarcode]: status,
      };
      attendanceHistoryRef.current = {
        ...attendanceHistoryRef.current,
        [todayKey]: {
          ...(attendanceHistoryRef.current[todayKey] || {}),
          [cleanBarcode]: status,
        },
      };

      let updatedStudents = appStudentsRef.current;
      
      // Derive totals strictly from attendanceHistoryRef.current (never increment counters)
      const scannedTotals = computeStudentAttendanceTotals(cleanBarcode, attendanceHistoryRef.current);
      updatedStudents = appStudentsRef.current.map((s) =>
        String(s.barcode).trim() === cleanBarcode
          ? {
              ...s,
              totalAttendanceDays: scannedTotals.totalAttended,
              totalAbsentDays: scannedTotals.absent,
            }
          : s
      );
      appStudentsRef.current = updatedStudents;
      setStudents(updatedStudents);

      // Functional React state updates
      setAttendanceToday((prev) => ({ ...prev, [cleanBarcode]: status }));
      setAttendanceHistory((prev) => ({
        ...prev,
        [todayKey]: {
          ...(prev[todayKey] || {}),
          [cleanBarcode]: status,
        },
      }));
      setScanLogOrder((prev) => (prev.includes(cleanBarcode) ? prev : [cleanBarcode, ...prev]));
      setScanLogTimes((prev) => ({ ...prev, [cleanBarcode]: timeIso }));

      // Dual-Sync to Firebase immediately with sourceDeviceId
      dualSyncLiveScan({
        barcode: cleanBarcode,
        name: fullStudent.name,
        grade: fullStudent.groupGrade,
        days: fullStudent.groupDays,
        status,
        timeIso,
        timeDisplay: new Date(timeIso).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
        isPaid: isStudentPaid(payments?.[getCurrentMonthKey()], cleanBarcode),
        scannedBy: currentUser?.username || "الماسح",
        studentFallback: fullStudent,
        sourceDeviceId: getPersistentDeviceId(),
      });

      // Instant local save with batching using authoritative refs
      saveAttendanceAndStudentsBatch(
        attendanceTodayRef.current,
        scanLogOrderRef.current,
        scanLogTimesRef.current,
        updatedStudents,
        false,
        true,
        clearedScanBarcodesRef.current
      );

      // ⚡ Atomic High-Speed Broadcast to Server Hub (< 2ms) (if local server active)
      if (checkIsLocalServerHubAvailable()) {
        getSyncAuthHeaders({ "Content-Type": "application/json" })
          .then((headers) => {
            if (!headers.Authorization) return;
            return fetch("/api/sync/live-scan", {
              method: "POST",
              headers,
              body: JSON.stringify({
                barcode: cleanBarcode,
                status,
                timeIso,
                name: fullStudent?.name || `طالب ${cleanBarcode}`,
                grade: fullStudent?.groupGrade || "",
                days: fullStudent?.groupDays || "",
                scannedBy: currentUser?.username || "الماسح",
                sourceDeviceId: getPersistentDeviceId(),
              }),
            });
          })
          .catch(() => {});
      }

      // ⚡ Durable Local-First Outbox Write (UUID v4, IndexedDB, retry with backoff)
      enqueueOutboxOperation({
        entityType: "attendance",
        action: "upsert",
        recordKey: `${cleanBarcode}|${todayKey}|${activeSessionSlotId || "auto"}`,
        payload: {
          ...(fullStudent?.id ? { student_id: fullStudent.id } : {}),
          barcode: cleanBarcode,
          student_name: fullStudent?.name || `طالب ${cleanBarcode}`,
          date_key: todayKey,
          session_slot_id: activeSessionSlotId || "auto",
          time_recorded: timeIso,
          status,
          scanned_by: currentUser?.username || "الماسح",
          deleted_at: null,
          deleted_by: null,
        },
      }).catch((err) => {
        console.error("[Outbox] Failed to persist offline attendance scan:", err);
      });

      // ⚡ Immediate Cloud Persistence when online (non-blocking background write)
      if (typeof navigator === "undefined" || navigator.onLine) {
        cloudRecordAttendance(
          cleanBarcode,
          status,
          timeIso,
          fullStudent?.name || `طالب ${cleanBarcode}`,
          currentUser?.username || "الماسح",
          fullStudent,
          activeSessionSlotId || "auto"
        ).catch((err) => {
          console.warn("[App] Asynchronous cloud scan error (preserved in outbox):", err);
        });
      }
    } catch (err: any) {
      console.error("[App] Failed to commit scan attendance:", err);
    }
  }, [payments, currentUser, activeSessionSlotId]);

  // Handler: Manual sync for group attendance session in one single operation
  const handleSyncGroupSession = useCallback(async () => {
    return await flushPendingSyncToCloud(true);
  }, []);

  // Handler: Finish and Lock Group Session with optimistic UI update and single parallel bulk commit
  const handleFinishGroup = useCallback(async (
    grade: GradeName,
    days: GroupDays,
    absentList: { student: Student; message: string; type?: "غائب" }[],
    lateList: { student: Student; message: string; type?: "تأخير" }[],
    crossDayList?: { student: Student; message: string; type?: "عكس_أيام" }[]
  ) => {
    // 1️⃣ Live Event Pipeline: Coordinated batch push to `live_events/today` in background
    setTimeout(() => {
      const batchEvents = [
        ...(absentList || []).map((a) => ({
          studentId: a.student.barcode,
          status: "غائب" as const,
          timestamp: Date.now(),
        })),
        ...(lateList || []).map((l) => ({
          studentId: l.student.barcode,
          status: "تأخير" as const,
          timestamp: Date.now(),
        })),
      ];
      if (batchEvents.length > 0) {
        pushLiveAttendanceBatch(batchEvents);
      }
    }, 0);

    const groupStudents = (appStudentsRef.current || students).filter(
      (s) => s.groupGrade === grade && isSameGroupDays(s.groupDays, days)
    );

    const absentBarcodesList = (absentList || []).map((a) => String(a.student.barcode).trim());
    const lateBarcodesList = (lateList || []).map((l) => String(l.student.barcode).trim());
    const todayKey = getTodayKey();

    const updatedToday = { ...attendanceTodayRef.current, ...attendanceToday };
    const absentBarcodes = new Set(absentBarcodesList);
    const lateBarcodes = new Set(lateBarcodesList);
    
    // Explicitly update status for EVERY student registered in this group
    groupStudents.forEach((student) => {
      const b = String(student.barcode).trim();
      const priorStatus = attendanceTodayRef.current[b] || attendanceToday[b];

      if (absentBarcodes.has(b)) {
        if (priorStatus === "حضور" || priorStatus === "تأخير" || priorStatus === "عوض الحصة" || priorStatus === "معوض") {
          updatedToday[b] = priorStatus;
        } else {
          // حماية طالب التعويض: نطبق فحص التعويض فقط إذا لم يحضر الطالب فعلياً في يوم مجموعته اليوم
          const compCheck = checkStudentCompensationForDate(
            student,
            todayKey,
            attendanceHistoryRef.current,
            attendanceTodayRef.current
          );
          if (compCheck.hasCompensated) {
            updatedToday[b] = "عوض الحصة";
            absentBarcodes.delete(b);
          } else {
            updatedToday[b] = "غائب";
          }
        }
      } else if (lateBarcodes.has(b)) {
        updatedToday[b] = "تأخير";
      } else {
        // الطالب حضر فعلياً في يوم مجموعته الأساسي -> يسجل حضور/تأخير ولا يتحول إلى عوض الحصة
        updatedToday[b] = priorStatus === "تأخير" ? "تأخير" : "حضور";
      }
    });

    (crossDayList || []).forEach((item) => {
      const b = String(item.student.barcode).trim();
      updatedToday[b] = attendanceToday[b] === "تأخير" ? "تأخير" : "حضور";
    });

    const presentBarcodesList = groupStudents
      .map((s) => String(s.barcode).trim())
      .filter((b) => updatedToday[b] === "حضور");

    // Include cross-day / compensation students in the official attendance batch
    const crossDayStudents = (crossDayList || []).map((item) => item.student);
    const allSessionStudents = [...groupStudents, ...crossDayStudents];
    const crossDayPresentBarcodes = (crossDayList || [])
      .map((item) => String(item.student.barcode).trim())
      .filter((b) => updatedToday[b] === "حضور");
    const crossDayLateBarcodes = (crossDayList || [])
      .map((item) => String(item.student.barcode).trim())
      .filter((b) => updatedToday[b] === "تأخير");

    const fullPresentBarcodesList = Array.from(new Set([...presentBarcodesList, ...crossDayPresentBarcodes]));
    const fullLateBarcodesList = Array.from(new Set([...lateBarcodesList, ...crossDayLateBarcodes]));

    // ⚡ OPTIMISTIC UI UPDATE:
    // Snapshot current state for rollback if network operation fails
    const prevScanOrder = scanLogOrderRef.current;
    const prevScanTimes = scanLogTimesRef.current;
    const prevToday = attendanceTodayRef.current;
    const prevHistory = attendanceHistoryRef.current;
    const prevStudents = appStudentsRef.current;

    const groupBarcodes = new Set([
      ...groupStudents.map((s) => String(s.barcode).trim()),
      ...(crossDayList || []).map((c) => String(c.student.barcode).trim()),
    ]);
    const clearedScanOrder = (prevScanOrder || []).filter((b) => !groupBarcodes.has(b));

    const updatedHistory = {
      ...attendanceHistory,
      [todayKey]: updatedToday,
    };

    const updatedStudents = (appStudentsRef.current || students).map((s) => {
      const b = String(s.barcode).trim();
      if (absentBarcodes.has(b)) {
        const totals = computeStudentAttendanceTotals(b, updatedHistory);
        return {
          ...s,
          totalAttendanceDays: totals.totalAttended,
          totalAbsentDays: totals.absent,
        };
      }
      return s;
    });

    const prevClearedScans = clearedScanBarcodesRef.current;
    const clearedAtMs = Date.now();
    const updatedClearedScans: Record<string, number> = { ...prevClearedScans };
    groupBarcodes.forEach((b) => {
      updatedClearedScans[b] = clearedAtMs;
    });

    // Apply state locally in 0ms (Instant Optimistic UI update)
    attendanceTodayRef.current = updatedToday;
    attendanceHistoryRef.current = updatedHistory;
    appStudentsRef.current = updatedStudents;
    scanLogOrderRef.current = clearedScanOrder;
    clearedScanBarcodesRef.current = updatedClearedScans;

    setAttendanceToday(updatedToday);
    setAttendanceHistory(updatedHistory);
    setStudents(updatedStudents);
    setScanLogOrder(clearedScanOrder);

    saveAttendanceAndStudentsBatch(
      updatedToday,
      clearedScanOrder,
      prevScanTimes,
      updatedStudents,
      true,
      false,
      updatedClearedScans
    );

    try {
      // ⚡ Single Parallel Bulk Database Insertion: save all records in one Supabase call
      await cloudFinishGroupAttendance(
        grade,
        days,
        todayKey,
        absentBarcodesList.filter(b => updatedToday[b] === "غائب"),
        fullLateBarcodesList,
        fullPresentBarcodesList,
        currentUser?.username || "الماسح",
        allSessionStudents
      );

      // Dual-sync in background without blocking
      setTimeout(() => {
        dualSyncGroupFinished({
          grade,
          days,
          absentBarcodes: Array.from(absentBarcodes).filter(b => updatedToday[b] === "غائب"),
          lateBarcodes: fullLateBarcodesList,
          presentBarcodes: fullPresentBarcodesList,
          dateKey: todayKey,
          finishedBy: currentUser?.username || "الماسح",
          allStudents: allSessionStudents,
        });
      }, 0);

      setSyncBanner({
        show: true,
        type: "online-synced",
        message: `⚡ تم تثبيت حضور مجموعة (${grade} - ${days}) في السحابة وتفريغ قائمة الحصة فورياً!`,
      });
      setTimeout(() => setSyncBanner(null), 4000);
    } catch (err: any) {
      console.error("[App] Failed to commit group attendance to cloud, rolling back:", err);
      // Rollback to previous state on failure
      attendanceTodayRef.current = prevToday;
      attendanceHistoryRef.current = prevHistory;
      appStudentsRef.current = prevStudents;
      scanLogOrderRef.current = prevScanOrder;
      clearedScanBarcodesRef.current = prevClearedScans;

      setAttendanceToday(prevToday);
      setAttendanceHistory(prevHistory);
      setStudents(prevStudents);
      setScanLogOrder(prevScanOrder);

      saveAttendanceAndStudentsBatch(prevToday, prevScanOrder, prevScanTimes, prevStudents, false, false, prevClearedScans);
      throw err;
    }
  }, [attendanceToday, attendanceHistory, scanLogOrder, scanLogTimes, students, currentUser]);

  // Handler: Remove single student from active scanner screen & cancel attendance (e.g. wrong card scanned)
  const handleRemoveFromScanner = useCallback(async (barcode: string) => {
    const cleanBarcode = String(barcode).trim();
    if (!cleanBarcode) return;
    const todayKey = getTodayKey();

    // 1. Compute filtered scan queue & times
    const updatedOrder = (scanLogOrderRef.current || scanLogOrder).filter(
      (b) => String(b).trim() !== cleanBarcode
    );
    const updatedTimes = { ...(scanLogTimesRef.current || scanLogTimes) };
    delete updatedTimes[cleanBarcode];

    // 2. Remove from today's attendance & history
    const priorStatus = attendanceTodayRef.current?.[cleanBarcode] || attendanceToday?.[cleanBarcode];
    const updatedToday = { ...(attendanceTodayRef.current || attendanceToday) };
    delete updatedToday[cleanBarcode];

    const updatedHistory = { ...(attendanceHistoryRef.current || attendanceHistory) };
    if (updatedHistory[todayKey]) {
      const dayData = { ...updatedHistory[todayKey] };
      delete dayData[cleanBarcode];
      updatedHistory[todayKey] = dayData;
    }

    // 3. Recompute attendance totals directly from updatedHistory (never decrement counters)
    const removedTotals = computeStudentAttendanceTotals(cleanBarcode, updatedHistory);
    const updatedStudents = (appStudentsRef.current || students).map((s) =>
      String(s.barcode).trim() === cleanBarcode
        ? {
            ...s,
            totalAttendanceDays: removedTotals.totalAttended,
            totalAbsentDays: removedTotals.absent,
          }
        : s
    );

    // 4. Update authoritative refs immediately
    scanLogOrderRef.current = updatedOrder;
    scanLogTimesRef.current = updatedTimes;
    attendanceTodayRef.current = updatedToday;
    attendanceHistoryRef.current = updatedHistory;
    appStudentsRef.current = updatedStudents;

    // 5. Update React state
    setScanLogOrder(updatedOrder);
    setScanLogTimes(updatedTimes);
    setAttendanceToday(updatedToday);
    setAttendanceHistory(updatedHistory);
    setStudents(updatedStudents);

    // 6. Save batch locally & record tombstone
    saveAttendanceDeletedKey(cleanBarcode, todayKey);
    saveAttendanceAndStudentsBatch(updatedToday, updatedOrder, updatedTimes, updatedStudents, false);
    saveScanLogData(updatedOrder, updatedTimes);

    // 7. Cloud persistence & multi-device realtime sync
    try {
      await cloudDeleteAttendance(cleanBarcode, todayKey);
    } catch (err) {
      console.warn("[App] Cloud delete attendance warning:", err);
    }
    dualSyncAttendanceDelete(cleanBarcode, todayKey);

    const targetStudent = updatedStudents.find((s) => String(s.barcode).trim() === cleanBarcode);
    const studentName = targetStudent?.name || `كود ${cleanBarcode}`;

    setSyncBanner({
      show: true,
      type: "online-synced",
      message: `🗑️ تم إلغاء مسح وحذف الطالب (${studentName}) من طابور الحضور اليوم بنجاح!`,
    });
    setTimeout(() => setSyncBanner(null), 4000);
  }, [scanLogOrder, scanLogTimes, attendanceToday, attendanceHistory, students]);

  // Handler: Clear current session scans for a grade with full isolation from previous classes
  const handleClearSessionScans = useCallback((grade: GradeName, resetTodayAttendance = false) => {
    const { updatedToday, remainingScanOrder, remainingScanTimes } = saveClearSessionScansForGrade(
      grade,
      resetTodayAttendance
    );
    setScanLogOrder(remainingScanOrder);
    setScanLogTimes(remainingScanTimes);
    if (resetTodayAttendance) {
      setAttendanceToday(updatedToday);
      const todayKey = getTodayKey();
      setAttendanceHistory((prev) => ({ ...prev, [todayKey]: updatedToday }));
    }
  }, []);

  // Handler: Add Single Student
  const handleAddStudent = useCallback(async (newStudent: Student, cardFee = 0) => {
    const cleanBarcode = String(newStudent.barcode).trim();
    try {
      // 1. Purge any tombstone for this barcode so it is never dropped or blocked
      purgeTombstoneBarcode(cleanBarcode);

      // 2. ⚡ STRICT CLOUD-FIRST: Await Supabase insertion
      const addResult = await cloudAddStudent(newStudent, cardFee, currentUser?.username || "admin");
      const committedStudent = addResult?.student || newStudent;

      // 3. Functional state update to avoid stale closures
      setStudents((prev) => {
        const filtered = prev.filter((s) => String(s.barcode).trim() !== cleanBarcode);
        const updated = [committedStudent, ...filtered];
        appStudentsRef.current = updated;
        saveStudentsData(updated);
        return updated;
      });

      // 4. Dual-Sync for multi-device broadcast
      dualSyncStudentSave(committedStudent, "add");

      if (cardFee > 0) {
        const today = getTodayKey();
        const monthKey = getCurrentMonthKey();
        const newPayment: PaymentRecord = addResult?.payment || {
          barcode: cleanBarcode,
          month: monthKey,
          monthKey,
          amount: cardFee,
          date: today,
          time: formatTimeArabic(),
          note: "رسوم استخراج كارت الباركود الذكي",
          isCardFee: true,
          recordedBy: currentUser?.username || "admin",
        };

        await cloudRecordPayment({
          barcode: cleanBarcode,
          amount: cardFee,
          monthKey,
          date: today,
          note: newPayment.note,
          recordedBy: currentUser?.username || "admin",
          studentFallback: committedStudent,
        });

        setPayments((prev) => {
          const monthData = prev[monthKey] || {};
          const updatedPayments = {
            ...prev,
            [monthKey]: {
              ...monthData,
              [`card_${cleanBarcode}`]: newPayment,
            },
          };
          paymentsRef.current = updatedPayments;
          savePaymentsData(updatedPayments);
          return updatedPayments;
        });

        dualSyncPaymentRecord({
          barcode: cleanBarcode,
          monthKey,
          amount: cardFee,
          date: today,
          time: newPayment.time,
          note: newPayment.note,
          recordedBy: currentUser?.username || "admin",
          studentFallback: committedStudent,
        });
      }
    } catch (err: any) {
      console.error("[App] Failed to add student to cloud:", err);
      alert(`❌ فشل إضافة الطالب في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [currentUser]);

  // Handler: Save WhatsApp Group Link per Grade
  const handleSaveGradeWhatsAppLink = useCallback((grade: string, link: string) => {
    setGradeWhatsAppLinks((prev) => ({ ...prev, [grade]: link.trim() }));
    saveSingleGradeWhatsAppLink(grade, link.trim());
  }, []);

  // Handler: Bulk Import Students from Excel
  const handleBulkImport = useCallback(async (newStudentsList: Student[]) => {
    try {
      await cloudBulkImportStudents(newStudentsList);
      const activeBarcodes = new Set(newStudentsList.map((s) => String(s.barcode).trim()));
      newStudentsList.forEach((s) => purgeTombstoneBarcode(s.barcode));

      setStudents((prev) => {
        const filtered = prev.filter((s) => !activeBarcodes.has(String(s.barcode).trim()));
        const updated = [...newStudentsList, ...filtered];
        appStudentsRef.current = updated;
        saveStudentsData(updated);
        return updated;
      });

      dualSyncBulkStudents(newStudentsList);
      setSyncBanner({
        show: true,
        type: "online-synced",
        message: `⚡ تم استيراد وحفظ ${newStudentsList.length} طالب سحابياً بنجاح!`,
      });
      setTimeout(() => setSyncBanner(null), 4000);
    } catch (err: any) {
      console.error("[App] Failed to bulk import students to cloud:", err);
      alert(`❌ فشل استيراد الطلاب سحابياً: ${err?.message || "خطأ غير معروف"}`);
    }
  }, []);

  // Handler: Update Student Info (with full barcode migration)
  const handleUpdateStudent = useCallback(async (oldBarcode: string, updatedStudent: Student) => {
    try {
      await cloudUpdateStudent(oldBarcode, updatedStudent);

      setStudents((prev) => {
        const updated = prev.map((s) => (s.barcode === oldBarcode ? updatedStudent : s));
        appStudentsRef.current = updated;

        if (oldBarcode !== updatedStudent.barcode) {
          // Migrate attendance today
          const newAttToday = { ...attendanceToday };
          if (newAttToday[oldBarcode]) {
            newAttToday[updatedStudent.barcode] = newAttToday[oldBarcode];
            delete newAttToday[oldBarcode];
            setAttendanceToday(newAttToday);
          }

          // Migrate scan log
          const newScanOrder = scanLogOrder.map((b) => (b === oldBarcode ? updatedStudent.barcode : b));
          const newScanTimes = { ...scanLogTimes };
          if (newScanTimes[oldBarcode]) {
            newScanTimes[updatedStudent.barcode] = newScanTimes[oldBarcode];
            delete newScanTimes[oldBarcode];
          }
          setScanLogOrder(newScanOrder);
          setScanLogTimes(newScanTimes);

          saveAttendanceAndStudentsBatch(newAttToday, newScanOrder, newScanTimes, updated);

          dualSyncStudentDelete(oldBarcode);
          dualSyncStudentSave(updatedStudent, "add");
        } else {
          saveStudentsData(updated);
          dualSyncStudentSave(updatedStudent, "update");
        }
        return updated;
      });
    } catch (err: any) {
      console.error("[App] Failed to update student in cloud:", err);
      alert(`❌ فشل تحديث بيانات الطالب في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [attendanceToday, scanLogOrder, scanLogTimes]);

  // Handler: Delete Single Student
  const handleDeleteStudent = useCallback(async (barcode: string) => {
    const b = String(barcode).trim();
    const currentList = appStudentsRef.current || [];
    const student = currentList.find((s) => String(s.barcode).trim() === b);
    try {
      // 1. Delete from Supabase PostgreSQL
      await cloudDeleteStudent(b, student?.id);

      // 2. Functional state update
      setStudents((prev) => {
        const updated = prev.filter((s) => String(s.barcode).trim() !== b);
        appStudentsRef.current = updated;
        saveStudentsData(updated, b);
        return updated;
      });

      // 3. Clean up local scans and today's attendance for the deleted student
      setAttendanceToday((prev) => {
        if (!prev[b]) return prev;
        const next = { ...prev };
        delete next[b];
        attendanceTodayRef.current = next;
        return next;
      });
      setScanLogOrder((prev) => prev.filter((code) => code !== b));
      setScanLogTimes((prev) => {
        if (!prev[b]) return prev;
        const next = { ...prev };
        delete next[b];
        scanLogTimesRef.current = next;
        return next;
      });

      // 4. Multi-channel broadcast & tombstone propagation
      dualSyncStudentDelete(b, student?.id);
    } catch (err: any) {
      console.error("[App] Failed to delete student from cloud:", err);
      alert(`❌ فشل حذف الطالب من السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, []);

  // Handler: Clear All Data
  const handleClearAllData = useCallback(() => {
    setStudents([]);
    setAttendanceToday({});
    setScanLogOrder([]);
    setScanLogTimes({});
    clearAllSystemData();
    alert("تم مسح كافة البيانات بنجاح وتحديث السحابة.");
  }, []);

  // Handler: Manual Status Change in Attendance Report or Scanner
  const handleChangeAttendanceStatus = useCallback(async (barcode: string, dateKey: string, newStatus: string) => {
    const todayKey = getTodayKey();
    const isToday = dateKey === todayKey;
    const cleanB = String(barcode).trim();

    if (newStatus === "حذف") {
      if (isToday) {
        await handleRemoveFromScanner(cleanB);
        return;
      } else {
        // Historical date attendance deletion
        const dateMap = { ...(attendanceHistory[dateKey] || {}) };
        const prevStatus = dateMap[cleanB];
        delete dateMap[cleanB];
        const updatedHistory = { ...attendanceHistory, [dateKey]: dateMap };
        setAttendanceHistory(updatedHistory);

        const histTotals = computeStudentAttendanceTotals(cleanB, updatedHistory);
        const updatedStudents = students.map((s) =>
          s.barcode === cleanB
            ? {
                ...s,
                totalAttendanceDays: histTotals.totalAttended,
                totalAbsentDays: histTotals.absent,
              }
            : s
        );
        setStudents(updatedStudents);

        saveAttendanceDeletedKey(cleanB, dateKey);
        saveAttendanceHistoryData(updatedHistory, updatedStudents);

        try {
          await cloudDeleteAttendance(cleanB, dateKey);
        } catch (err) {
          console.warn("[App] Cloud delete attendance warning:", err);
        }
        dualSyncAttendanceDelete(cleanB, dateKey);
        return;
      }
    }
    
    const prevStatus = isToday ? attendanceToday[barcode] : (attendanceHistory[dateKey]?.[barcode]);
    if (prevStatus === newStatus) return;

    const studentObj = students.find((s) => s.barcode === barcode);

    try {
      // ⚡ Cloud-First: Commit to Supabase attendance_logs
      await cloudChangeAttendanceStatus(
        barcode,
        dateKey,
        newStatus,
        studentObj?.name || `طالب ${barcode}`,
        currentUser?.username || "admin",
        studentObj
      );

      const dateMap = attendanceHistory[dateKey] || {};
      const updatedDateMap = { ...dateMap, [barcode]: newStatus };
      const updatedHistory = { ...attendanceHistory, [dateKey]: updatedDateMap };

      setAttendanceHistory(updatedHistory);

      let updatedToday = attendanceToday;
      if (isToday) {
        updatedToday = { ...attendanceToday, [barcode]: newStatus };
        setAttendanceToday(updatedToday);
      }

      const changedTotals = computeStudentAttendanceTotals(barcode, updatedHistory);
      const updatedStudents = students.map((s) =>
        s.barcode === barcode
          ? {
              ...s,
              totalAttendanceDays: changedTotals.totalAttended,
              totalAbsentDays: changedTotals.absent,
            }
          : s
      );

      setStudents(updatedStudents);

      // Save and sync atomically for both today and historical date changes
      if (isToday) {
        saveAttendanceAndStudentsBatch(updatedToday, scanLogOrder, scanLogTimes, updatedStudents, true);
      } else {
        saveAttendanceHistoryData(updatedHistory, updatedStudents);
      }

      dualSyncAttendanceStatusChange({
        barcode,
        studentName: studentObj?.name || `طالب ${barcode}`,
        status: newStatus,
        dateKey,
        updatedBy: currentUser?.username || "admin",
        studentFallback: studentObj,
      });
    } catch (err: any) {
      console.error("[App] Failed to change attendance status in cloud:", err);
      alert(`❌ فشل تعديل حالة الحضور سحابياً: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [attendanceToday, attendanceHistory, scanLogOrder, scanLogTimes, students, currentUser]);

  // Handler: Record Payment
  const handleRecordPayment = useCallback(async (
    barcode: string,
    amount: number,
    monthKey: string,
    note?: string
  ) => {
    const today = getTodayKey();
    const time = formatTimeArabic();
    const noteText = note || `اشتراك شهر ${monthKey}`;
    const studentObj = students.find((s) => s.barcode === barcode);

    try {
      // ⚡ STRICT CLOUD-FIRST: Await Supabase insertion
      await cloudRecordPayment({
        barcode,
        amount,
        monthKey,
        date: today,
        note: noteText,
        recordedBy: currentUser?.username || "admin",
        studentFallback: studentObj,
      });

      const monthData = payments[monthKey] || {};
      const newRecord: PaymentRecord = {
        barcode,
        month: monthKey,
        monthKey,
        amount,
        date: today,
        time,
        note: noteText,
        recordedBy: currentUser?.username || "admin",
      };

      setPayments((prev) => {
        const monthData = prev[monthKey] || {};
        const updatedPayments = {
          ...prev,
          [monthKey]: {
            ...monthData,
            [barcode]: newRecord,
          },
        };
        paymentsRef.current = updatedPayments;
        savePaymentsData(updatedPayments);
        return updatedPayments;
      });

      dualSyncPaymentRecord({
        barcode,
        monthKey,
        amount,
        date: today,
        time,
        note: noteText,
        recordedBy: currentUser?.username || "admin",
        studentFallback: studentObj,
      });
    } catch (err: any) {
      console.error("[App] Failed to record payment in cloud:", err);
      alert(`❌ فشل تسجيل الاشتراك في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [currentUser]);

  // Handler: Update / Move Payment (e.g. change month from 8 to 9, or correct amount/notes)
  const handleUpdatePayment = useCallback(async (
    oldMonthKey: string,
    barcode: string,
    newMonthKey: string,
    newAmount: number,
    newNote: string,
    newDate?: string
  ) => {
    const existing = paymentsRef.current[oldMonthKey]?.[barcode];
    const today = getTodayKey();
    const time = formatTimeArabic();
    const finalDate = newDate || existing?.date || today;
    const finalNote = newNote || `اشتراك شهر ${newMonthKey}`;
    const studentObj = appStudentsRef.current?.find((s) => s.barcode === barcode);

    try {
      // ⚡ STRICT CLOUD-FIRST: Await Supabase update
      await cloudUpdatePayment({
        oldMonthKey,
        newMonthKey,
        barcode,
        newAmount,
        newNote: finalNote,
        newDate: finalDate,
        recordedBy: existing?.recordedBy || currentUser?.username || "admin",
        studentFallback: studentObj,
      });

      setPayments((prev) => {
        const updatedPayments = { ...prev };

        // Remove from old month
        if (updatedPayments[oldMonthKey]) {
          const oldMonthMap = { ...updatedPayments[oldMonthKey] };
          delete oldMonthMap[barcode];
          updatedPayments[oldMonthKey] = oldMonthMap;
        }

        // Add to new month
        const newMonthMap = { ...(updatedPayments[newMonthKey] || {}) };
        newMonthMap[barcode] = {
          barcode,
          month: newMonthKey,
          monthKey: newMonthKey,
          amount: newAmount,
          date: finalDate,
          time: existing?.time || time,
          note: finalNote,
          recordedBy: existing?.recordedBy || currentUser?.username || "admin",
          isCardFee: existing?.isCardFee,
        };
        updatedPayments[newMonthKey] = newMonthMap;
        paymentsRef.current = updatedPayments;
        savePaymentsData(updatedPayments);
        return updatedPayments;
      });

      dualSyncPaymentUpdate({
        oldMonthKey,
        newMonthKey,
        barcode,
        newAmount,
        newNote: finalNote,
        newDate: finalDate,
        recordedBy: existing?.recordedBy || currentUser?.username || "admin",
        studentFallback: studentObj,
      });
    } catch (err: any) {
      console.error("[App] Failed to update payment in cloud:", err);
      alert(`❌ فشل تعديل الاشتراك في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [currentUser]);

  // Handler: Delete Payment (revert student to unpaid for this month)
  const handleDeletePayment = useCallback(async (monthKey: string, barcode: string) => {
    const existing = paymentsRef.current[monthKey]?.[barcode];
    if (!existing) return;

    try {
      // ⚡ STRICT CLOUD-FIRST: Await Supabase deletion
      await cloudDeletePayment(monthKey, barcode, existing?.id);

      const paymentKey = `${monthKey}_${String(barcode).trim()}`;
      setPayments((prev) => {
        const updatedPayments = { ...prev };
        if (updatedPayments[monthKey]) {
          const monthMap = { ...updatedPayments[monthKey] };
          delete monthMap[barcode];
          updatedPayments[monthKey] = monthMap;
        }
        paymentsRef.current = updatedPayments;
        savePaymentsData(updatedPayments, paymentKey);
        return updatedPayments;
      });

      dualSyncPaymentDelete({
        barcode,
        monthKey,
        paymentId: existing?.id,
      });
    } catch (err: any) {
      console.error("[App] Failed to delete payment from cloud:", err);
      alert(`❌ فشل حذف الاشتراك من السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, []);

  // Handler: Record Exam Grade
  const handleRecordExamGrade = useCallback(async (
    barcode: string,
    examTitle: string,
    score: number,
    maxScore: number
  ) => {
    const pct = Math.round((score / maxScore) * 100);
    const scoreFormatted = `${score}/${maxScore} (${pct}%)`;
    const targetStudent = students.find((s) => s.barcode === barcode);

    try {
      // ⚡ STRICT CLOUD-FIRST: Await Supabase insertion into homework table
      await cloudRecordExamGrade({
        barcode,
        studentName: targetStudent?.name || `طالب ${barcode}`,
        examTitle,
        score,
        maxScore,
        recordedBy: currentUser?.username || "admin",
        studentFallback: targetStudent,
      });

      const updated = students.map((s) => {
        if (s.barcode === barcode) {
          const scores = s.totalExamScores ? [...s.totalExamScores, pct] : [pct];
          const pointsBonus = pct === 100 ? 20 : pct >= 90 ? 10 : pct >= 75 ? 5 : 0;
          const newExamRecord: StudentExamRecord = {
            id: `exam_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            examTitle,
            date: getTodayKey(),
            score,
            maxScore,
            percentage: pct,
          };
          const examHistory = Array.isArray(s.examHistory) && s.examHistory.length > 0
            ? [...s.examHistory, newExamRecord]
            : (s.totalExamScores || []).map((sc, i) => ({
                id: `exam_${s.barcode}_${i + 1}`,
                examTitle: `امتحان دوري ${i + 1}`,
                date: s.createdAt ? s.createdAt.slice(0, 10) : getTodayKey(),
                score: sc,
                maxScore: 100,
                percentage: sc,
                notes: "سجل محفوظ",
              })).concat(newExamRecord);

          return {
            ...s,
            lastExamTitle: examTitle,
            lastExamScore: scoreFormatted,
            totalExamScores: scores,
            examHistory,
            points: 0,
          };
        }
        return s;
      });

      setStudents(updated);
      saveStudentsData(updated);

      dualSyncExamGrade({
        barcode,
        studentName: targetStudent?.name,
        examTitle,
        score,
        maxScore,
        percentage: pct,
        notes: `رصد درجة امتحان: ${examTitle} (${scoreFormatted})`,
        recordedBy: currentUser?.username || "admin",
        studentFallback: targetStudent,
      });
    } catch (err: any) {
      console.error("[App] Failed to record exam grade to cloud:", err);
      alert(`❌ فشل رصد الدرجة في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [students, currentUser]);

  // Handler: Update Full Student Exam Ledger (Supports unlimited past exams: 10, 100, 1000+)
  const handleUpdateStudentExams = useCallback(
    async (barcode: string, updatedExams: StudentExamRecord[], pointsDelta: number = 0) => {
      const targetStudent = students.find((s) => s.barcode === barcode);
      const updatedScores = updatedExams.map((e) => e.percentage);
      const last = updatedExams[updatedExams.length - 1];
      const lastTitle = last ? last.examTitle : "";
      const lastScore = last ? `${last.score}/${last.maxScore} (${last.percentage}%)` : "";
      const newPoints = (targetStudent?.points || 0) + pointsDelta;

      const updated = students.map((s) => {
        if (s.barcode === barcode) {
          return {
            ...s,
            examHistory: updatedExams,
            totalExamScores: updatedScores,
            lastExamTitle: lastTitle,
            lastExamScore: lastScore,
            points: 0,
          };
        }
        return s;
      });

      setStudents(updated);
      saveStudentsData(updated);

      if (last) {
        try {
          await cloudRecordExamGrade({
            barcode,
            studentName: targetStudent?.name || `طالب ${barcode}`,
            examTitle: lastTitle,
            score: last.score,
            maxScore: last.maxScore,
            recordedBy: currentUser?.username || "admin",
          });

          dualSyncExamGrade({
            barcode,
            studentName: targetStudent?.name,
            examTitle: lastTitle,
            score: last.score,
            maxScore: last.maxScore,
            notes: `سجل امتحانات الطالب (${updatedExams.length} امتحان)`,
            recordedBy: currentUser?.username || "admin",
            studentFallback: targetStudent,
          });
        } catch (err) {
          console.warn("[App] Cloud sync of student exam ledger warning:", err);
        }
      }
    },
    [students, currentUser]
  );

  // Handler: Delete all attendance records for a specific date
  const handleDeleteDateAttendance = useCallback(
    async (dateKey: string) => {
      const updatedHistory = { ...attendanceHistory };
      delete updatedHistory[dateKey];
      setAttendanceHistory(updatedHistory);
      saveAttendanceHistoryData(updatedHistory);

      const isToday = dateKey === getTodayKey();
      if (isToday) {
        setAttendanceToday({});
        saveAttendanceTodayData({});
      }

      const currentLocal = loadLocalData();
      syncDataToCloud({
        ...currentLocal,
        attendanceHistory: updatedHistory,
        attendanceToday: isToday ? {} : (currentLocal.attendanceToday || {}),
      });
    },
    [attendanceHistory]
  );

  // Handler: Update Grade Record from Cumulative Table
  const handleUpdateGradeRecord = useCallback(async (
    barcode: string,
    lastTitle: string,
    lastScore: string,
    newPoints: number,
    updatedScores: number[]
  ) => {
    const targetStudent = students.find((s) => s.barcode === barcode);
    const match = lastScore.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)/);
    const score = match ? parseFloat(match[1]) : 100;
    const maxScore = match ? parseFloat(match[2]) : 100;
    const pct = Math.round((score / maxScore) * 100);

    try {
      // ⚡ STRICT CLOUD-FIRST: Await Supabase insertion/update
      await cloudRecordExamGrade({
        barcode,
        studentName: targetStudent?.name || `طالب ${barcode}`,
        examTitle: lastTitle,
        score,
        maxScore,
        recordedBy: currentUser?.username || "admin",
      });

      const updated = students.map((s) => {
        if (s.barcode === barcode) {
          return {
            ...s,
            lastExamTitle: lastTitle,
            lastExamScore: lastScore,
            points: 0,
            totalExamScores: updatedScores,
          };
        }
        return s;
      });
      setStudents(updated);
      saveStudentsData(updated);

      dualSyncExamGrade({
        barcode,
        studentName: targetStudent?.name,
        examTitle: lastTitle,
        score,
        maxScore,
        notes: `تعديل رصد درجة: ${lastTitle} (${lastScore})`,
        recordedBy: currentUser?.username || "admin",
        studentFallback: targetStudent,
      });
    } catch (err: any) {
      console.error("[App] Failed to update grade record in cloud:", err);
      alert(`❌ فشل تعديل الدرجة في السحابة: ${err?.message || "خطأ غير معروف"}`);
    }
  }, [students, currentUser]);

  // Handler: Manage Staff Profiles (Supabase Auth + public.staff_profiles)
  const handleAddUser = async (_newUser: UserAccount) => {
    throw new Error(
      "لإضافة موظف جديد، أنشئ حسابه من Supabase Dashboard (Authentication → Users) ثم أضفه في جدول staff_profiles."
    );
  };

  const handleUpdateUser = async (originalUsername: string, updatedUser: UserAccount) => {
    if (!updatedUser.id) {
      throw new Error("لا يمكن تعديل حساب بدون معرّف Supabase Auth (user_id).");
    }
    const normalizedRole = updatedUser.role === "admin" ? "admin" : "assistant";
    const saved = await updateStaffProfile(updatedUser.id, {
      username: updatedUser.username,
      displayName: updatedUser.displayName,
      role: normalizedRole,
      permissions: updatedUser.permissions,
      isActive: updatedUser.isActive,
    });
    setUsersList((prev) =>
      prev.map((u) => (u.id === saved.id || u.username === originalUsername ? saved : u))
    );
    if (currentUser?.id === saved.id || currentUser?.username === originalUsername) {
      setCurrentUser(saved);
    }
  };

  const handleDeleteUser = async (username: string) => {
    const target = usersList.find((u) => u.username === username);
    if (!target?.id) {
      throw new Error("لا يمكن تعطيل حساب بدون معرّف Supabase Auth (user_id).");
    }
    await handleUpdateUser(username, { ...target, isActive: false });
  };

  // Handler: Change Password via Supabase Auth (re-authenticates current password first)
  const handleChangePassword = async (currentPass: string, newPass: string) => {
    if (!currentUser) throw new Error("يرجى تسجيل الدخول أولاً.");
    await changeCurrentStaffPassword(currentPass, newPass);
  };

  // Handler: Update Group Default Price
  const handleUpdateGroupPrice = async (grade: GradeName, newPrice: number) => {
    const updated = { ...groupPrices, [grade]: newPrice };
    setGroupPrices(updated);
    saveGroupPricesData(updated);
    await cloudUpdateGroupPrices(updated);
  };

  // Handlers for WhatsApp Outbox
  const handleMarkWhatsAppSent = (id: string) => {
    markWhatsAppMessageSent(id);
    const nowStr = formatTimeArabic();
    setPendingWhatsAppMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, status: "sent", sentAt: nowStr } : m))
    );
  };

  const handleMarkAllWhatsAppSent = () => {
    markAllWhatsAppMessagesSent();
    const nowStr = formatTimeArabic();
    setPendingWhatsAppMessages((prev) =>
      prev.map((m) => (m.status === "pending" ? { ...m, status: "sent", sentAt: nowStr } : m))
    );
  };

  const handleDeleteWhatsAppMessage = (id: string) => {
    deletePendingWhatsAppMessage(id);
    setPendingWhatsAppMessages((prev) => prev.filter((m) => m.id !== id));
  };

  const handleClearAllWhatsAppMessages = () => {
    clearAllPendingWhatsAppMessages();
    setPendingWhatsAppMessages([]);
  };

  const handleUpdateWhatsAppMessageText = (id: string, newText: string) => {
    const updated = pendingWhatsAppMessages.map((m) =>
      m.id === id ? { ...m, message: newText } : m
    );
    savePendingWhatsAppMessages(updated);
    setPendingWhatsAppMessages(updated);
  };

  const pendingWhatsAppCount = pendingWhatsAppMessages.filter(
    (m) => m.status === "pending"
  ).length;

  const unreadPlatformMessagesCount = useMemo(() => {
    return platformMessages.filter((m) => m.status === "pending").length;
  }, [platformMessages]);

  return (
    <div
      dir="rtl"
      data-theme={theme}
      className={`min-h-screen ${
        theme === "light"
          ? "bg-slate-100 text-slate-900"
          : "bg-[#070b14] text-slate-100"
      } font-['Readex_Pro','Cairo',sans-serif] selection:bg-amber-500 selection:text-black`}
    >
      {/* 1. Auth Overlay (Supabase Auth Login) */}
      {!authReady && (
        <div className="fixed inset-0 z-50 bg-[#060a14] flex items-center justify-center text-amber-300 font-bold text-sm">
          جاري التحقق من الجلسة...
        </div>
      )}
      {authReady && !currentUser && (
        <AuthOverlay
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            if (user.role === "admin") {
              fetchAllStaffProfiles()
                .then((list) => setUsersList(list))
                .catch((err) => console.error("[Auth] Failed to fetch staff list:", err));
            }
          }}
        />
      )}

      {currentUser && (
        <div className="flex flex-col h-screen overflow-hidden">
          {/* Top Navbar */}
          <Navbar
            currentUser={currentUser}
            currentDateText={formatArabicDate()}
            isOnline={syncStatus.isOnline}
            isSyncing={syncStatus.isSyncing}
            hasPendingSync={syncStatus.hasPendingSync}
            isQuotaExceeded={syncStatus.isQuotaExceeded}
            realtimeStatus={globalRealtimeStatus}
            onManualSync={handleManualSync}
            onOpenMultiDeviceSync={() => setIsMultiDeviceSyncModalOpen(true)}
            unreadPlatformMessagesCount={unreadPlatformMessagesCount}
            onNavigateToPlatformMessages={() => handleSelectTab("platform-messages")}
            pendingWhatsAppCount={pendingWhatsAppCount}
            onOpenWhatsAppOutbox={() => setIsWhatsAppOutboxOpen(true)}
            theme={theme}
            onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
            voiceEnabled={voiceEnabled}
            onToggleVoice={() => setVoiceEnabled(!voiceEnabled)}
            onLogout={() => {
              signOutStaff().catch((err) => console.error("[Auth] Sign out error:", err));
              setCurrentUser(null);
              setUsersList([]);
            }}
            activeSessionSlotId={activeSessionSlotId}
            onChangeSessionSlot={(slotId) => setActiveSessionSlotId(slotId)}
            onOpenQuickScan={() => setActiveTab("attendance-scan")}
            onOpenPrintAllPDF={() => setPrintModal({ open: true, type: "all" })}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            outboxPendingCount={outboxStatus.pendingCount}
            outboxFailedCount={outboxStatus.failedCount}
            outboxConflictCount={outboxStatus.conflictCount}
            lastSuccessfulSyncIso={outboxStatus.lastSyncAtIso}
            onOpenOutboxModal={() => setIsOutboxModalOpen(true)}
          />

          {/* Floating Synchronization Notification Banner */}
          {syncBanner?.show && (
            <div className="px-4 py-2 max-w-5xl mx-auto w-full no-print">
              <div
                className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl text-xs md:text-sm font-black border shadow-lg transition-all animate-fadeIn ${
                  syncBanner.type === "online-synced"
                    ? "bg-emerald-950/90 text-emerald-300 border-emerald-500/40 shadow-emerald-950/40"
                    : "bg-amber-950/90 text-amber-300 border-amber-500/40 shadow-amber-950/40"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {syncBanner.type === "online-synced" ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : (
                    <WifiOff className="w-5 h-5 text-amber-400 shrink-0" />
                  )}
                  <span>{syncBanner.message}</span>
                </div>
                <button
                  onClick={() => setSyncBanner(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-white/70 hover:text-white cursor-pointer"
                  title="إغلاق التنبيه"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Pending WhatsApp Outbox Global Notice Banner */}
          {pendingWhatsAppCount > 0 && (
            <div className="px-4 py-1.5 max-w-5xl mx-auto w-full no-print">
              <div className="bg-gradient-to-r from-emerald-950/90 via-[#0a1a16] to-emerald-950/90 border border-emerald-500/50 p-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xl">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-xl bg-emerald-500/20 text-emerald-400">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-black text-emerald-300">
                    توجد لديك <span className="font-mono text-white underline">{pendingWhatsAppCount}</span> رسائل واتساب معلقة (غياب / تأخير / درجات / مصاريف) بانتظار الإرسال!
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIsWhatsAppOutboxOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-black text-xs font-black shadow-md shadow-emerald-500/20 transition-all flex items-center gap-1.5 cursor-pointer transform hover:scale-105"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>إرسال كافة رسائل الواتساب الآن 🚀</span>
                </button>
              </div>
            </div>
          )}

          {/* Main Layout Area: Separated into isolated scrolling Sidebar & isolated Main Container */}
          <div className="flex flex-1 min-w-0 overflow-hidden relative">
            {/* Sidebar Navigation */}
            <Sidebar
              activeTab={activeTab}
              currentUser={currentUser}
              isOpen={isSidebarOpen}
              onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
              onSelectTab={handleSelectTab}
              onCloseMobile={() => setIsSidebarOpen(false)}
              onOpenPdfModal={(type) => setPrintModal({ open: true, type })}
              onOpenPrintCards={() => setIsCardsModalOpen(true)}
              onOpenBulkHomework={() => setIsBulkHomeworkModalOpen(true)}
            />

            {/* Tab Body View Container with dedicated independent scrolling */}
            <main
              ref={mainScrollRef}
              className="flex-1 overflow-y-auto h-full p-3 md:p-6 lg:p-8 max-w-full min-w-0 custom-scrollbar relative"
            >
              <div className="max-w-7xl mx-auto w-full min-w-0 pb-16">
                {activeTab === "attendance-scan" && (
                <AttendanceScanner
                  students={students}
                  attendanceToday={attendanceToday}
                  attendanceHistory={attendanceHistory}
                  scanLogOrder={scanLogOrder}
                  scanLogTimes={scanLogTimes}
                  payments={payments}
                  activeSessionSlotId={activeSessionSlotId}
                  voiceEnabled={voiceEnabled}
                  onRecordAttendance={handleRecordAttendance}
                  onFinishGroup={handleFinishGroup}
                  onRemoveFromScanner={handleRemoveFromScanner}
                  onClearSessionScans={handleClearSessionScans}
                  onChangeStatus={handleChangeAttendanceStatus}
                  onSyncGroupSession={handleSyncGroupSession}
                  onNavigateToReport={() => setActiveTab("stats")}
                />
              )}

              {activeTab === "homework-tracker" && (
                <HomeworkTrackerTab
                  students={students}
                  attendanceToday={attendanceToday}
                  onGoToMessages={() => handleSelectTab("platform-messages")}
                />
              )}

              {activeTab === "add-student" && (
                <AddStudentTab
                  students={students}
                  groupPrices={groupPrices}
                  onAddStudent={handleAddStudent}
                />
              )}

              {activeTab === "stats" && (
                <DailyAttendanceReport
                  students={students}
                  attendanceHistory={attendanceHistory}
                  onUpdateStatus={handleChangeAttendanceStatus}
                  onDeleteDateRecords={handleDeleteDateAttendance}
                  onOpenPdfModal={(type, targetDate, targetAttendanceMap) =>
                    setPrintModal({ open: true, type, targetDate, targetAttendanceMap })
                  }
                />
              )}

              {activeTab === "cumulative-report" && (
                <CumulativeGradesReport
                  students={students}
                  onUpdateGradeRecord={handleUpdateGradeRecord}
                  onUpdateStudentExams={handleUpdateStudentExams}
                  onOpenPdfModal={(type) => setPrintModal({ open: true, type })}
                />
              )}

              {activeTab === "pay-expenses" && (
                <PayExpensesTab
                  students={students}
                  payments={payments}
                  groupPrices={groupPrices}
                  onRecordPayment={handleRecordPayment}
                  onUpdatePayment={handleUpdatePayment}
                  onDeletePayment={handleDeletePayment}
                />
              )}

              {activeTab === "expenses" && (
                <FinancialsTab
                  students={students}
                  payments={payments}
                  groupPrices={groupPrices}
                  onOpenMultiDeviceSync={() => setIsMultiDeviceSyncModalOpen(true)}
                  onRecordPayment={handleRecordPayment}
                  onUpdatePayment={handleUpdatePayment}
                  onDeletePayment={handleDeletePayment}
                />
              )}

              {activeTab === "grades" && (
                <ExamGradesTab
                  students={students}
                  onRecordGrade={handleRecordExamGrade}
                />
              )}

              {activeTab === "early-warning" && (
                <EarlyWarningTab
                  students={students}
                  payments={payments}
                />
              )}

              {activeTab === "certificates" && (
                <CertificatesTab students={students} />
              )}

              {activeTab === "excel-integration" && (
                <ExcelIntegrationTab
                  students={students}
                  payments={payments}
                  attendanceHistory={attendanceHistory}
                  onBulkImportStudents={handleBulkImport}
                />
              )}

              {activeTab === "platform-messages" && (
                <PlatformMessagingTab
                  students={students}
                  messages={platformMessages}
                  attendanceToday={attendanceToday}
                  payments={payments}
                  onOpenManualWhatsApp={() => handleSelectTab("whatsapp-engine")}
                />
              )}

              {activeTab === "whatsapp-engine" && (
                <WhatsAppDirectTab
                  students={students}
                  onOpenWhatsAppOutbox={() => setIsWhatsAppOutboxOpen(true)}
                  pendingWhatsAppCount={pendingWhatsAppCount}
                />
              )}

              {activeTab === "manage-students" && (
                <ManageStudentsTab
                  students={students}
                  payments={payments}
                  groupPrices={groupPrices}
                  onUpdateStudent={handleUpdateStudent}
                  onDeleteStudent={handleDeleteStudent}
                  onClearAllData={handleClearAllData}
                  onOpenPrintCards={() => setIsCardsModalOpen(true)}
                  onOpenMultiDeviceSync={() => setIsMultiDeviceSyncModalOpen(true)}
                  onRecordPayment={handleRecordPayment}
                  onUpdatePayment={handleUpdatePayment}
                  onDeletePayment={handleDeletePayment}
                />
              )}

              {activeTab === "users" && (
                <UsersTab
                  usersList={usersList}
                  currentUser={currentUser}
                  onAddUser={handleAddUser}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                />
              )}

              {activeTab === "settings" && (
                <SettingsTab
                  currentUser={currentUser}
                  groupPrices={groupPrices}
                  theme={theme}
                  onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
                  onChangePassword={handleChangePassword}
                  onUpdateGroupPrice={handleUpdateGroupPrice}
                />
              )}
              </div>
            </main>
          </div>
        </div>
      )}

      {/* Grade-by-Grade Independent PDF Multi-Page Modal */}
      {printModal.open && (
        <PrintPDFModal
          type={printModal.type}
          students={students}
          attendanceToday={printModal.targetAttendanceMap || attendanceToday}
          payments={payments}
          groupPrices={groupPrices}
          targetDate={printModal.targetDate}
          onClose={() => setPrintModal({ ...printModal, open: false })}
        />
      )}

      {/* Student Barcode ID Cards Grid Modal */}
      {isCardsModalOpen && (
        <PrintCardsModal
          students={students}
          onClose={() => setIsCardsModalOpen(false)}
        />
      )}

      {/* Offline WhatsApp Outbox Queue Modal */}
      {isWhatsAppOutboxOpen && (
        <PendingWhatsAppOutboxModal
          isOpen={isWhatsAppOutboxOpen}
          onClose={() => setIsWhatsAppOutboxOpen(false)}
          pendingMessages={pendingWhatsAppMessages}
          isOnline={syncStatus.isOnline}
          onMarkSent={handleMarkWhatsAppSent}
          onMarkAllSent={handleMarkAllWhatsAppSent}
          onDeleteMessage={handleDeleteWhatsAppMessage}
          onClearAll={handleClearAllWhatsAppMessages}
          onUpdateMessageText={handleUpdateWhatsAppMessageText}
        />
      )}

      {/* Multi-Device Cloud Sync & Backup Modal */}
      {isMultiDeviceSyncModalOpen && (
        <MultiDeviceSyncModal
          isOpen={isMultiDeviceSyncModalOpen}
          onClose={() => setIsMultiDeviceSyncModalOpen(false)}
          students={students}
          payments={payments}
          groupPrices={groupPrices}
          isOnline={syncStatus.isOnline}
          onRecordPayment={handleRecordPayment}
        />
      )}

      {/* Bulk Group Homework Platform Notifications Modal */}
      {isBulkHomeworkModalOpen && (
        <BulkHomeworkModal
          isOpen={isBulkHomeworkModalOpen}
          onClose={() => setIsBulkHomeworkModalOpen(false)}
          students={students}
          attendanceToday={attendanceToday}
          targetDate={getTodayKey()}
        />
      )}

      {/* Phase 3 Offline Outbox & Conflict Resolution Modal */}
      <SyncStatusBar
        isOpen={isOutboxModalOpen}
        onClose={() => setIsOutboxModalOpen(false)}
        status={outboxStatus}
        onAfterSync={() => {
          flushOutbox(false).catch(() => {});
        }}
      />
    </div>
  );
}

import React, { useEffect, useState, useCallback } from "react";
import {
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  X,
  Clock,
  ShieldAlert,
  RotateCcw,
  GitMerge,
} from "lucide-react";
import {
  OutboxOperation,
  SyncStatusSnapshot,
  readAllOutboxOperations,
  retryFailedOperationNow,
  resolveConflictKeepLocal,
  resolveConflictKeepServer,
  flushOutbox,
  pullIncrementalChangesFromServer,
} from "../services/offlineOutbox";

interface SyncStatusBarProps {
  isOpen: boolean;
  onClose: () => void;
  status: SyncStatusSnapshot;
  onAfterSync?: () => void;
}

const ENTITY_LABELS_AR: Record<string, string> = {
  student: "طالب",
  attendance: "حضور",
  payment: "سداد",
  exam: "امتحان",
  homework: "واجب",
  chat: "رسالة",
  group_schedule: "موعد مجموعة",
};

function formatLastSync(iso: string | null): string {
  if (!iso) return "لم تتم بعد";
  try {
    return new Date(iso).toLocaleString("ar-EG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({
  isOpen,
  onClose,
  status,
  onAfterSync,
}) => {
  const [operations, setOperations] = useState<OutboxOperation[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadOperations = useCallback(async () => {
    const ops = await readAllOutboxOperations();
    setOperations(ops);
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadOperations().catch(() => {});
    }
  }, [isOpen, status, loadOperations]);

  if (!isOpen) return null;

  const conflicts = operations.filter((o) => o.status === "conflict");
  const failed = operations.filter((o) => o.status === "failed");
  const pending = operations.filter((o) => o.status === "pending" || o.status === "syncing");

  const handleSyncAllNow = async () => {
    setIsSyncingAll(true);
    setActionMessage(null);
    try {
      const res = await flushOutbox(true);
      if (status.isOnline) {
        await pullIncrementalChangesFromServer().catch(() => {});
      }
      await loadOperations();
      setActionMessage(
        `تم تأكيد ${res.confirmed} عملية${res.failed > 0 ? ` • متبقٍ ${res.failed} فاشلة` : ""}${
          res.conflicts > 0 ? ` • ${res.conflicts} تعارض` : ""
        }.`
      );
      onAfterSync?.();
    } catch (err: any) {
      setActionMessage(err?.message || "تعذر إتمام المزامنة.");
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleRetryOne = async (opId: string) => {
    setBusyId(opId);
    setActionMessage(null);
    try {
      await retryFailedOperationNow(opId);
      await loadOperations();
    } catch (err: any) {
      setActionMessage(err?.message || "تعذرت إعادة المحاولة.");
    } finally {
      setBusyId(null);
    }
  };

  const handleKeepLocal = async (opId: string) => {
    setBusyId(opId);
    setActionMessage(null);
    try {
      await resolveConflictKeepLocal(opId);
      await loadOperations();
      onAfterSync?.();
    } catch (err: any) {
      setActionMessage(err?.message || "تعذر اعتماد التعديل المحلي.");
    } finally {
      setBusyId(null);
    }
  };

  const handleKeepServer = async (opId: string) => {
    setBusyId(opId);
    setActionMessage(null);
    try {
      await resolveConflictKeepServer(opId);
      await loadOperations();
      onAfterSync?.();
    } catch (err: any) {
      setActionMessage(err?.message || "تعذر اعتماد نسخة السيرفر.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl bg-[#0b1224] border border-indigo-500/30 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#070c1e]">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center border ${
                status.isOnline
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-400"
              }`}
            >
              {status.isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-white">حالة الاتصال وطابور المزامنة (Offline Outbox)</h2>
              <p className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                <span>{status.isOnline ? "متصل بالإنترنت" : "وضع الأوفلاين (العمليات محفوظة محلياً)"}</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  آخر مزامنة: {formatLastSync(status.lastSyncAtIso)}
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-3 gap-3 px-6 py-4 border-b border-slate-800/80 bg-[#091022]">
          <div className="rounded-2xl p-3 bg-indigo-950/40 border border-indigo-500/25 text-center">
            <div className="text-2xl font-black text-indigo-300 font-mono">{status.pendingCount}</div>
            <div className="text-[11px] font-bold text-slate-400 mt-0.5">قيد الإرسال</div>
          </div>
          <div className="rounded-2xl p-3 bg-rose-950/40 border border-rose-500/25 text-center">
            <div className="text-2xl font-black text-rose-300 font-mono">{status.failedCount}</div>
            <div className="text-[11px] font-bold text-slate-400 mt-0.5">فشلت (محفوظة)</div>
          </div>
          <div className="rounded-2xl p-3 bg-amber-950/40 border border-amber-500/25 text-center">
            <div className="text-2xl font-black text-amber-300 font-mono">{status.conflictCount}</div>
            <div className="text-[11px] font-bold text-slate-400 mt-0.5">تحتاج مراجعة</div>
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80">
          <div className="text-xs text-slate-400 font-mono">
            مؤشر السيرفر (sync_seq): <span className="text-indigo-300 font-bold">{status.lastSyncSeq}</span>
          </div>
          <button
            onClick={handleSyncAllNow}
            disabled={isSyncingAll || status.isSyncing || !status.isOnline}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-xs cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAll || status.isSyncing ? "animate-spin" : ""}`} />
            <span>{isSyncingAll || status.isSyncing ? "جارٍ المزامنة..." : "إرسال ومزامنة الكل الآن"}</span>
          </button>
        </div>

        {actionMessage && (
          <div className="mx-6 mt-3 px-3 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-xs text-indigo-200 font-bold">
            {actionMessage}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {operations.length === 0 && (
            <div className="py-10 text-center text-slate-400 space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <p className="text-sm font-bold text-emerald-300">كل العمليات متأكدة ومتزامنة مع السيرفر</p>
              <p className="text-xs text-slate-500">مفيش أي عمليات معلقة أو متعارضة في طابور الجهاز.</p>
            </div>
          )}

          {/* Conflicts needing human choice */}
          {conflicts.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <GitMerge className="w-4 h-4" />
                <span>تعارضات تحتاج قرار بشري ({conflicts.length})</span>
              </h3>
              {conflicts.map((op) => (
                <div
                  key={op.id}
                  className="p-3.5 rounded-2xl bg-amber-950/25 border border-amber-500/40 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-white">
                        {ENTITY_LABELS_AR[op.entityType] || op.entityType} — {op.recordKey}
                      </span>
                      <p className="text-[11px] text-amber-200/90 mt-0.5">{op.conflictReason}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">{op.id.slice(0, 8)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleKeepLocal(op.id)}
                      disabled={busyId === op.id || !status.isOnline}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      اعتماد تعديلي
                    </button>
                    <button
                      onClick={() => handleKeepServer(op.id)}
                      disabled={busyId === op.id}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      اعتماد نسخة السيرفر
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Failed operations (never dropped) */}
          {failed.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>عمليات فشلت وتنتظر إعادة المحاولة ({failed.length})</span>
              </h3>
              {failed.map((op) => (
                <div
                  key={op.id}
                  className="p-3.5 rounded-2xl bg-rose-950/25 border border-rose-500/40 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-white">
                        {ENTITY_LABELS_AR[op.entityType] || op.entityType} — {op.recordKey}
                      </span>
                      <p className="text-[11px] text-rose-200 mt-0.5 break-all">{op.lastError}</p>
                    </div>
                    <span className="text-[10px] font-mono text-rose-300 shrink-0">
                      محاولة #{op.retryCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400">UUID: {op.id.slice(0, 13)}…</span>
                    <button
                      onClick={() => handleRetryOne(op.id)}
                      disabled={busyId === op.id || !status.isOnline}
                      className="flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>إعادة المحاولة</span>
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Pending operations */}
          {pending.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>عمليات محفوظة أوفلاين بانتظار تأكيد السيرفر ({pending.length})</span>
              </h3>
              <div className="space-y-1.5">
                {pending.slice(0, 50).map((op) => (
                  <div
                    key={op.id}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-200">
                        {ENTITY_LABELS_AR[op.entityType] || op.entityType}
                      </span>
                      <span className="text-slate-500 mx-1.5">•</span>
                      <span className="text-slate-300 font-mono">{op.recordKey}</span>
                    </div>
                    <span className="text-[10px] font-mono text-indigo-300">
                      {op.status === "syncing" ? "جارٍ الإرسال..." : "معلقة"}
                    </span>
                  </div>
                ))}
                {pending.length > 50 && (
                  <p className="text-[11px] text-slate-500 text-center">
                    +{pending.length - 50} عملية إضافية محفوظة في IndexedDB
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

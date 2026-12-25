-- ============================================================================
-- PHASE 3 — OFFLINE & SYNC ROLLBACK (Safe & Non-Destructive)
-- File: supabase/migrations/20261225_003_phase3_offline_sync_rollback.sql
--
-- Notes: Preserves sync_operations, sync_conflicts, and all sync_seq values
-- so zero history or conflict records are lost during rollback.
-- ============================================================================

begin;

drop trigger if exists trg_sync_seq_students on public.students;
drop trigger if exists trg_sync_seq_attendance on public.attendance_logs;
drop trigger if exists trg_sync_seq_payments on public.payments;
drop trigger if exists trg_sync_seq_exams on public.exams;
drop trigger if exists trg_sync_seq_homework on public.homework;
drop trigger if exists trg_sync_seq_chat on public.chat_messages;
drop trigger if exists trg_sync_seq_group_schedules on public.group_schedules;

drop function if exists public.assign_sync_seq();
drop function if exists public.get_latest_sync_cursor();

commit;

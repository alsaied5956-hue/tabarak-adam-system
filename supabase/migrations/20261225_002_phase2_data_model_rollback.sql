-- ============================================================================
-- PHASE 2 — DATA MODEL ROLLBACK (Safe & Non-Destructive)
-- File: supabase/migrations/20261225_002_phase2_data_model_rollback.sql
--
-- Notes:
--   - Does NOT drop public.exams, public.audit_logs, or public.group_schedules
--     so zero real records are ever lost during rollback.
--   - Re-enables admin UPDATE/DELETE policy on public.payments only if needed.
-- ============================================================================

begin;

drop trigger if exists trg_audit_students on public.students;
drop trigger if exists trg_audit_payments on public.payments;
drop trigger if exists trg_audit_exams on public.exams;
drop trigger if exists trg_audit_attendance_changes on public.attendance_logs;
drop trigger if exists trg_audit_staff_profiles on public.staff_profiles;

drop trigger if exists trg_payments_immutable on public.payments;
drop function if exists public.prevent_payment_mutation();

grant update, delete on table public.payments to authenticated;

drop policy if exists payments_update_admin on public.payments;
create policy payments_update_admin
    on public.payments for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

drop policy if exists payments_delete_admin on public.payments;
create policy payments_delete_admin
    on public.payments for delete
    to authenticated
    using (public.is_admin());

drop view if exists public.student_attendance_totals;

-- Restore previous attendance constraint ONLY if no duplicate (student_id, date_key) exist
do $$
begin
    if not exists (
        select 1
        from public.attendance_logs
        group by student_id, date_key
        having count(*) > 1
    ) then
        alter table public.attendance_logs
            drop constraint if exists unique_student_date_session_slot;
        alter table public.attendance_logs
            add constraint unique_student_session_attendance unique (student_id, date_key);
    end if;
end $$;

commit;

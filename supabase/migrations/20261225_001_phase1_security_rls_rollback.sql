-- ============================================================================
-- ROLLBACK FOR: supabase/migrations/20261225_001_phase1_security_rls.sql
--
-- Safety notes:
--   - Does NOT delete any student, attendance, payment, homework, or chat data.
--   - Keeps public.staff_profiles table intact so no staff role records are lost
--     (drop it manually ONLY after verifying you no longer need it).
--   - Drops the Phase 1 RLS policies and functions, and re-grants authenticated
--     access only (does NOT re-open anon "using (true)" blindly — if you must
--     temporarily revert during an emergency, decide explicitly!).
-- ============================================================================

begin;

do $$
declare
    pol record;
begin
    for pol in
        select schemaname, tablename, policyname
        from pg_policies
        where schemaname = 'public'
          and tablename in (
              'students',
              'attendance_logs',
              'payments',
              'homework',
              'chat_messages',
              'system_configs',
              'parent_accounts',
              'staff_profiles'
          )
    loop
        execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    end loop;
end $$;

-- Safer temporary fallback during emergency rollback: authenticated staff only (never anonymous)
create policy temp_rollback_students_auth on public.students for all to authenticated using (true) with check (true);
create policy temp_rollback_attendance_auth on public.attendance_logs for all to authenticated using (true) with check (true);
create policy temp_rollback_payments_auth on public.payments for all to authenticated using (true) with check (true);
create policy temp_rollback_homework_auth on public.homework for all to authenticated using (true) with check (true);
create policy temp_rollback_chat_auth on public.chat_messages for all to authenticated using (true) with check (true);
create policy temp_rollback_configs_auth on public.system_configs for all to authenticated using (true) with check (true);
create policy temp_rollback_parents_auth on public.parent_accounts for all to authenticated using (true) with check (true);

drop function if exists public.is_parent_of_student(uuid);
drop function if exists public.has_permission(text);
drop function if exists public.is_staff();
drop function if exists public.is_admin();
drop function if exists public.current_staff_role();

-- Drop additive trigger (keep staff_profiles rows & parent_accounts.auth_user_id data safe)
drop trigger if exists on_staff_profile_updated on public.staff_profiles;

commit;

-- Optional manual cleanup ONLY if you are 100% sure no auth links are needed:
-- alter table public.parent_accounts drop column if exists auth_user_id;
-- drop table if exists public.staff_profiles;

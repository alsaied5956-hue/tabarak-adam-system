-- ============================================================================
-- PHASE 1 — SECURITY MIGRATION (Additive & Reversible)
-- File: supabase/migrations/20261225_001_phase1_security_rls.sql
--
-- Purpose:
--   1. Create public.staff_profiles linked to Supabase Auth (auth.users).
--   2. Add nullable auth_user_id column to public.parent_accounts (prepares
--      for parent sign-in without choosing SMS or breaking existing rows).
--   3. Create SECURITY DEFINER helper functions (fixed search_path = public).
--   4. Drop ALL open "using (true)" / "with check (true)" RLS policies.
--   5. Apply strict role-based RLS (admin, assistant, parent). anon = ZERO access.
--   6. Do NOT delete any existing data or drop any existing table.
--
-- Rollback:
--   Run supabase/migrations/20261225_001_phase1_security_rls_rollback.sql
--
-- IMPORTANT BEFORE APPLYING:
--   After running this migration, immediately bootstrap your first admin row
--   using your real Supabase Auth user UID (see bottom of this file).
--   Until at least one admin exists in staff_profiles, all client reads/writes
--   fail closed (safe default).
-- ============================================================================

begin;

-- 1. Staff Profiles (replaces plaintext users inside system_configs)
create table if not exists public.staff_profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    username text not null unique,
    display_name text,
    email text,
    role text not null check (role in ('admin', 'assistant')),
    permissions text[] not null default array[]::text[],
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_staff_profiles_role on public.staff_profiles(role);
create index if not exists idx_staff_profiles_active on public.staff_profiles(is_active);

-- Reuse existing handle_updated_at() if present
do $$
begin
    if exists (select 1 from pg_proc where proname = 'handle_updated_at' and pronamespace = 'public'::regnamespace) then
        drop trigger if exists on_staff_profile_updated on public.staff_profiles;
        create trigger on_staff_profile_updated
            before update on public.staff_profiles
            for each row
            execute function public.handle_updated_at();
    end if;
end $$;

-- 2. Additive nullable auth link on parent_accounts (fail-closed until parent auth method is chosen)
alter table public.parent_accounts
    add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

create index if not exists idx_parent_accounts_auth_user_id on public.parent_accounts(auth_user_id);

-- 3. SECURITY DEFINER RBAC helper functions (fixed search_path prevents hijacking)
create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select sp.role
    from public.staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.is_active = true
    limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_staff_role() = 'admin', false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_staff_role() in ('admin', 'assistant'), false);
$$;

create or replace function public.has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.staff_profiles sp
        where sp.user_id = auth.uid()
          and sp.is_active = true
          and (
              sp.role = 'admin'
              or (sp.role = 'assistant' and perm = any(sp.permissions))
          )
    );
$$;

create or replace function public.is_parent_of_student(target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.parent_accounts pa
        join public.students s on s.id = target_student_id
        where pa.auth_user_id = auth.uid()
          and pa.is_active = true
          and (
              s.barcode = any(pa.student_barcodes)
              or (pa.parent_phone is not null and pa.parent_phone <> '' and s.parent_phone = pa.parent_phone)
          )
    );
$$;

revoke all on function public.current_staff_role() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_staff() from public;
revoke all on function public.has_permission(text) from public;
revoke all on function public.is_parent_of_student(uuid) from public;

grant execute on function public.current_staff_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.is_parent_of_student(uuid) to authenticated;

-- 4. Enable RLS on every table
alter table public.students enable row level security;
alter table public.attendance_logs enable row level security;
alter table public.payments enable row level security;
alter table public.homework enable row level security;
alter table public.chat_messages enable row level security;
alter table public.system_configs enable row level security;
alter table public.parent_accounts enable row level security;
alter table public.staff_profiles enable row level security;

-- 5. Remove EVERY existing open policy on these tables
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

-- 6. Strict Role-Based Policies (ZERO "using (true)" anywhere)

-- ---- staff_profiles ----
create policy staff_profiles_select_self_or_admin
    on public.staff_profiles for select
    to authenticated
    using (user_id = auth.uid() or public.is_admin());

create policy staff_profiles_insert_admin
    on public.staff_profiles for insert
    to authenticated
    with check (public.is_admin());

create policy staff_profiles_update_admin
    on public.staff_profiles for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

create policy staff_profiles_delete_admin
    on public.staff_profiles for delete
    to authenticated
    using (public.is_admin() and user_id <> auth.uid());

-- ---- students ----
create policy students_select_rbac
    on public.students for select
    to authenticated
    using (public.is_staff() or public.is_parent_of_student(id));

create policy students_insert_rbac
    on public.students for insert
    to authenticated
    with check (public.has_permission('add_student'));

create policy students_update_rbac
    on public.students for update
    to authenticated
    using (public.has_permission('edit_student'))
    with check (public.has_permission('edit_student'));

create policy students_delete_rbac
    on public.students for delete
    to authenticated
    using (public.is_admin() or public.has_permission('delete_student'));

-- ---- attendance_logs ----
create policy attendance_select_rbac
    on public.attendance_logs for select
    to authenticated
    using (public.is_staff() or public.is_parent_of_student(student_id));

create policy attendance_insert_rbac
    on public.attendance_logs for insert
    to authenticated
    with check (public.is_staff());

create policy attendance_update_rbac
    on public.attendance_logs for update
    to authenticated
    using (public.has_permission('change_status'))
    with check (public.has_permission('change_status'));

create policy attendance_delete_admin
    on public.attendance_logs for delete
    to authenticated
    using (public.is_admin());

-- ---- payments ----
create policy payments_select_rbac
    on public.payments for select
    to authenticated
    using (
        public.is_admin()
        or public.has_permission('view_revenues')
        or public.has_permission('pay_expenses')
        or public.is_parent_of_student(student_id)
    );

create policy payments_insert_rbac
    on public.payments for insert
    to authenticated
    with check (public.is_admin() or public.has_permission('pay_expenses'));

create policy payments_update_admin
    on public.payments for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

create policy payments_delete_admin
    on public.payments for delete
    to authenticated
    using (public.is_admin());

-- ---- homework (holds homework + legacy exams until Phase 2 split) ----
create policy homework_select_rbac
    on public.homework for select
    to authenticated
    using (public.is_staff() or public.is_parent_of_student(student_id));

create policy homework_insert_rbac
    on public.homework for insert
    to authenticated
    with check (public.is_staff());

create policy homework_update_rbac
    on public.homework for update
    to authenticated
    using (public.has_permission('add_grades') or public.has_permission('change_status'))
    with check (public.has_permission('add_grades') or public.has_permission('change_status'));

create policy homework_delete_admin
    on public.homework for delete
    to authenticated
    using (public.is_admin());

-- ---- chat_messages ----
create policy chat_select_rbac
    on public.chat_messages for select
    to authenticated
    using (public.is_staff() or public.is_parent_of_student(student_id));

create policy chat_insert_staff
    on public.chat_messages for insert
    to authenticated
    with check (
        public.is_staff()
        and sender_role in ('admin', 'assistant')
    );

create policy chat_insert_parent
    on public.chat_messages for insert
    to authenticated
    with check (
        public.is_parent_of_student(student_id)
        and sender_role = 'parent'
    );

create policy chat_update_staff
    on public.chat_messages for update
    to authenticated
    using (public.is_staff())
    with check (public.is_staff());

create policy chat_delete_admin
    on public.chat_messages for delete
    to authenticated
    using (public.is_admin());

-- ---- system_configs (BLOCK legacy plaintext 'users' row from non-admins; prefer deleting 'users' row manually AFTER migrating staff!) ----
create policy system_configs_select_staff
    on public.system_configs for select
    to authenticated
    using (public.is_admin() or (public.is_staff() and id <> 'users'));

create policy system_configs_insert_admin
    on public.system_configs for insert
    to authenticated
    with check (public.is_admin() or (public.has_permission('manage_prices') and id = 'group_prices'));

create policy system_configs_update_admin
    on public.system_configs for update
    to authenticated
    using (public.is_admin() or (public.has_permission('manage_prices') and id = 'group_prices'))
    with check (public.is_admin() or (public.has_permission('manage_prices') and id = 'group_prices'));

create policy system_configs_delete_admin
    on public.system_configs for delete
    to authenticated
    using (public.is_admin());

-- ---- parent_accounts ----
create policy parent_accounts_select_rbac
    on public.parent_accounts for select
    to authenticated
    using (public.is_staff() or auth_user_id = auth.uid());

create policy parent_accounts_write_admin
    on public.parent_accounts for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- 7. Remove default anon privileges completely on public data tables,
--    and explicitly grant DML to authenticated (every row stays strictly
--    gated by the RLS policies above).
revoke all on table
    public.students,
    public.attendance_logs,
    public.payments,
    public.homework,
    public.chat_messages,
    public.system_configs,
    public.parent_accounts,
    public.staff_profiles
from anon;

grant usage on schema public to authenticated;

grant select, insert, update, delete on table
    public.students,
    public.attendance_logs,
    public.payments,
    public.homework,
    public.chat_messages,
    public.system_configs,
    public.parent_accounts,
    public.staff_profiles
to authenticated;

commit;

-- ============================================================================
-- MANUAL BOOTSTRAP STEP (Run ONCE in Supabase SQL Editor after creating your
-- first admin account in Authentication -> Users):
--
--   insert into public.staff_profiles (user_id, username, display_name, email, role, permissions, is_active)
--   values (
--     '<PASTE_AUTH_USER_UUID_HERE>',
--     'owner',
--     'الأستاذة إيمان الدمشيتي',
--     '<ADMIN_EMAIL>',
--     'admin',
--     array[
--       'add_student','edit_student','delete_student','change_status',
--       'pay_expenses','view_revenues','add_grades','send_messages',
--       'manage_prices','early_warning','certificates','excel_integration'
--     ],
--     true
--   );
--
-- AFTER verifying login works, back up and then delete the legacy plaintext
-- 'users' row from public.system_configs (do NOT do this before verifying login!):
--   -- delete from public.system_configs where id = 'users';
-- ============================================================================

-- ============================================================================
-- PHASE 2 — DATA MODEL MIGRATION (Additive, Idempotent & Reversible)
-- File: supabase/migrations/20261225_002_phase2_data_model.sql
--
-- Features:
--   1. Soft deletes (deleted_at, deleted_by) on mutable tables.
--   2. Dedicated public.exams table + safe copy of exam rows out of homework
--      (original homework rows are NOT deleted).
--   3. Attendance session uniqueness: (student_id, date_key, session_slot_id)
--      + allow 'معوض' and 'إذن' statuses.
--   4. Append-only public.payments ledger with reversal rows (entry_type,
--      reverses_payment_id, is_card_fee, client_op_id) + immutable trigger.
--   5. Live computed attendance totals view (student_attendance_totals).
--   6. Configurable group_schedules table (replaces hardcoded group/late times).
--   7. Immutable audit_logs table + triggers (who, what, when, device_id).
--   8. Performance & delta-sync indexes (5000+ students / full year scale).
--   9. Strict RLS + explicit authenticated GRANTs + anon revoked.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. SOFT DELETES & METADATA COLUMNS (additive, zero data loss)
-- ----------------------------------------------------------------------------
alter table public.students
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists device_id text;

alter table public.attendance_logs
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists device_id text,
    add column if not exists client_op_id uuid,
    add column if not exists updated_at timestamptz not null default now();

alter table public.homework
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists device_id text,
    add column if not exists client_op_id uuid,
    add column if not exists updated_at timestamptz not null default now();

alter table public.chat_messages
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text,
    add column if not exists device_id text;

alter table public.parent_accounts
    add column if not exists deleted_at timestamptz,
    add column if not exists deleted_by text;

-- Triggers for updated_at on attendance_logs & homework
drop trigger if exists on_attendance_log_updated on public.attendance_logs;
create trigger on_attendance_log_updated
    before update on public.attendance_logs
    for each row
    execute function public.handle_updated_at();

drop trigger if exists on_homework_updated on public.homework;
create trigger on_homework_updated
    before update on public.homework
    for each row
    execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 2. ATTENDANCE UNIQUENESS INCLUDES SESSION + COMPENSATED / EXCUSED STATUS
-- ----------------------------------------------------------------------------
update public.attendance_logs
set session_slot_id = 'auto'
where session_slot_id is null or btrim(session_slot_id) = '';

alter table public.attendance_logs
    alter column session_slot_id set default 'auto',
    alter column session_slot_id set not null;

-- Drop old (student_id, date_key) constraint so two sessions on one day do not overwrite each other
alter table public.attendance_logs
    drop constraint if exists unique_student_session_attendance;

alter table public.attendance_logs
    drop constraint if exists unique_student_date_session_slot;

alter table public.attendance_logs
    add constraint unique_student_date_session_slot
    unique (student_id, date_key, session_slot_id);

-- Expand status check constraint to support 'معوض' and 'إذن'
alter table public.attendance_logs
    drop constraint if exists attendance_logs_status_check;

alter table public.attendance_logs
    add constraint attendance_logs_status_check
    check (status in ('حضور', 'تأخير', 'غياب', 'معوض', 'إذن'));

create unique index if not exists idx_attendance_client_op_id
    on public.attendance_logs(client_op_id)
    where client_op_id is not null;

-- ----------------------------------------------------------------------------
-- 3. DEDICATED EXAMS TABLE + SAFE NON-DESTRUCTIVE MIGRATION FROM HOMEWORK
-- ----------------------------------------------------------------------------
create table if not exists public.exams (
    id uuid primary key default uuid_generate_v4(),
    student_id uuid not null references public.students(id) on delete cascade,
    legacy_homework_id uuid unique,
    exam_title text not null,
    date_key text not null,            -- YYYY-MM-DD
    score numeric(6, 2) not null,
    max_score numeric(6, 2) not null default 20 check (max_score > 0),
    percentage numeric(5, 2) generated always as (round((score / max_score) * 100.0, 2)) stored,
    notes text,
    recorded_by text default 'admin',
    device_id text,
    client_op_id uuid unique,
    deleted_at timestamptz,
    deleted_by text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop trigger if exists on_exam_updated on public.exams;
create trigger on_exam_updated
    before update on public.exams
    for each row
    execute function public.handle_updated_at();

-- Copy existing exam rows (score IS NOT NULL) out of homework without deleting originals
insert into public.exams (
    student_id,
    legacy_homework_id,
    exam_title,
    date_key,
    score,
    max_score,
    notes,
    recorded_by,
    created_at,
    updated_at
)
select
    h.student_id,
    h.id,
    coalesce(nullif(btrim(h.title), ''), 'امتحان'),
    h.date_key,
    h.score,
    case
        when h.max_score is not null and h.max_score > 0 then h.max_score
        when h.score <= 10 then 10
        when h.score <= 15 then 15
        when h.score <= 20 then 20
        else 100
    end,
    h.notes,
    'migrated_from_homework',
    h.created_at,
    coalesce(h.updated_at, h.created_at)
from public.homework h
where h.student_id is not null
  and h.score is not null
on conflict (legacy_homework_id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. APPEND-ONLY PAYMENTS LEDGER (corrections are reversal rows)
-- ----------------------------------------------------------------------------
alter table public.payments
    add column if not exists entry_type text not null default 'payment',
    add column if not exists reverses_payment_id uuid references public.payments(id) on delete restrict,
    add column if not exists is_card_fee boolean not null default false,
    add column if not exists device_id text,
    add column if not exists client_op_id uuid;

alter table public.payments
    drop constraint if exists payments_entry_type_check;

alter table public.payments
    add constraint payments_entry_type_check
    check (entry_type in ('payment', 'reversal', 'adjustment'));

-- Drop unique (student_id, month_key) so partial payments & reversal rows coexist
alter table public.payments
    drop constraint if exists unique_student_month_payment;

create unique index if not exists idx_payments_client_op_id
    on public.payments(client_op_id)
    where client_op_id is not null;

-- Enforce append-only immutability on public.payments (no UPDATE, no DELETE)
create or replace function public.prevent_payment_mutation()
returns trigger
language plpgsql
as $$
begin
    raise exception 'Payments ledger is append-only. Use a reversal row (entry_type = ''reversal'') instead of UPDATE or DELETE.';
end;
$$;

drop trigger if exists trg_payments_immutable on public.payments;
create trigger trg_payments_immutable
    before update or delete on public.payments
    for each row
    execute function public.prevent_payment_mutation();

-- ----------------------------------------------------------------------------
-- 5. CALCULATED ATTENDANCE TOTALS VIEW (never trust incremented counters)
-- ----------------------------------------------------------------------------
create or replace view public.student_attendance_totals
with (security_invoker = true) as
select
    a.student_id,
    a.barcode,
    count(*) filter (where a.status = 'حضور' and a.deleted_at is null)::bigint as present_count,
    count(*) filter (where a.status = 'تأخير' and a.deleted_at is null)::bigint as late_count,
    count(*) filter (where a.status = 'غياب' and a.deleted_at is null)::bigint as absent_count,
    count(*) filter (where a.status = 'معوض' and a.deleted_at is null)::bigint as compensated_count,
    count(*) filter (where a.status = 'إذن' and a.deleted_at is null)::bigint as excused_count,
    count(*) filter (where a.status in ('حضور', 'تأخير') and a.deleted_at is null)::bigint as total_attended,
    count(*) filter (where a.deleted_at is null)::bigint as total_sessions
from public.attendance_logs a
group by a.student_id, a.barcode;

-- ----------------------------------------------------------------------------
-- 6. CONFIGURABLE GROUP SCHEDULES & LATE THRESHOLDS
-- ----------------------------------------------------------------------------
create table if not exists public.group_schedules (
    id uuid primary key default uuid_generate_v4(),
    slot_key text not null unique,
    label text not null,
    grade text,
    group_days text,
    start_hour integer not null check (start_hour between 0 and 23),
    start_minute integer not null default 0 check (start_minute between 0 and 59),
    late_grace_minutes integer not null default 15 check (late_grace_minutes between 0 and 120),
    end_hour integer not null check (end_hour between 0 and 23),
    end_minute integer not null default 59 check (end_minute between 0 and 59),
    is_active boolean not null default true,
    updated_at timestamptz not null default now(),
    updated_by text default 'admin'
);

drop trigger if exists on_group_schedule_updated on public.group_schedules;
create trigger on_group_schedule_updated
    before update on public.group_schedules
    for each row
    execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 7. AUDIT LOG (who, what, when, device) — append-only
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
    id uuid primary key default uuid_generate_v4(),
    actor_user_id uuid default auth.uid(),
    actor_role text,
    device_id text,
    action text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'SOFT_DELETE', 'REVERSAL')),
    table_name text not null,
    record_id text,
    old_data jsonb,
    new_data jsonb,
    created_at timestamptz not null default now()
);

create or replace function public.log_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_action text;
    v_record_id text;
    v_device_id text;
    v_old jsonb;
    v_new jsonb;
begin
    if tg_op = 'INSERT' then
        v_new := to_jsonb(new);
        v_record_id := coalesce(v_new ->> 'id', v_new ->> 'user_id', v_new ->> 'barcode');
        v_device_id := v_new ->> 'device_id';
        if tg_table_name = 'payments' and (v_new ->> 'entry_type') = 'reversal' then
            v_action := 'REVERSAL';
        else
            v_action := 'INSERT';
        end if;
    elsif tg_op = 'UPDATE' then
        v_old := to_jsonb(old);
        v_new := to_jsonb(new);
        v_record_id := coalesce(v_new ->> 'id', v_new ->> 'user_id', v_new ->> 'barcode');
        v_device_id := coalesce(v_new ->> 'device_id', v_old ->> 'device_id');
        if (v_old ->> 'deleted_at') is null and (v_new ->> 'deleted_at') is not null then
            v_action := 'SOFT_DELETE';
        else
            v_action := 'UPDATE';
        end if;
    else
        v_old := to_jsonb(old);
        v_record_id := coalesce(v_old ->> 'id', v_old ->> 'user_id', v_old ->> 'barcode');
        v_device_id := v_old ->> 'device_id';
        v_action := 'DELETE';
    end if;

    insert into public.audit_logs (
        actor_user_id,
        actor_role,
        device_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data
    ) values (
        auth.uid(),
        public.current_staff_role(),
        v_device_id,
        v_action,
        tg_table_name,
        v_record_id,
        v_old,
        v_new
    );

    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

revoke all on function public.log_audit_event() from public;

-- Attach audit triggers to core business tables (keeps attendance bulk fast by auditing updates/deletes + sensitive inserts)
drop trigger if exists trg_audit_students on public.students;
create trigger trg_audit_students
    after insert or update or delete on public.students
    for each row execute function public.log_audit_event();

drop trigger if exists trg_audit_payments on public.payments;
create trigger trg_audit_payments
    after insert on public.payments
    for each row execute function public.log_audit_event();

drop trigger if exists trg_audit_exams on public.exams;
create trigger trg_audit_exams
    after insert or update or delete on public.exams
    for each row execute function public.log_audit_event();

drop trigger if exists trg_audit_attendance_changes on public.attendance_logs;
create trigger trg_audit_attendance_changes
    after update or delete on public.attendance_logs
    for each row execute function public.log_audit_event();

drop trigger if exists trg_audit_staff_profiles on public.staff_profiles;
create trigger trg_audit_staff_profiles
    after insert or update or delete on public.staff_profiles
    for each row execute function public.log_audit_event();

-- ----------------------------------------------------------------------------
-- 8. INDEXES FOR 5000+ STUDENTS / FULL ACADEMIC YEAR / DELTA SYNC
-- ----------------------------------------------------------------------------
create index if not exists idx_students_updated_at on public.students(updated_at);
create index if not exists idx_students_active_not_deleted on public.students(grade, is_active) where deleted_at is null;

create index if not exists idx_attendance_date_session on public.attendance_logs(date_key, session_slot_id) where deleted_at is null;
create index if not exists idx_attendance_student_date_desc on public.attendance_logs(student_id, date_key desc) where deleted_at is null;
create index if not exists idx_attendance_updated_at on public.attendance_logs(updated_at);

create index if not exists idx_payments_student_month on public.payments(student_id, month_key, payment_date desc);
create index if not exists idx_payments_entry_type on public.payments(entry_type);
create index if not exists idx_payments_reverses on public.payments(reverses_payment_id) where reverses_payment_id is not null;

create index if not exists idx_homework_student_date_desc on public.homework(student_id, date_key desc) where deleted_at is null;
create index if not exists idx_homework_updated_at on public.homework(updated_at);

create index if not exists idx_exams_student_date_desc on public.exams(student_id, date_key desc) where deleted_at is null;
create index if not exists idx_exams_title on public.exams(exam_title) where deleted_at is null;
create index if not exists idx_exams_updated_at on public.exams(updated_at);

create index if not exists idx_audit_logs_table_created on public.audit_logs(table_name, created_at desc);
create index if not exists idx_audit_logs_actor_created on public.audit_logs(actor_user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 9. RLS & EXPLICIT GRANTS FOR NEW TABLES (anon = ZERO access)
-- ----------------------------------------------------------------------------
alter table public.exams enable row level security;
alter table public.group_schedules enable row level security;
alter table public.audit_logs enable row level security;

-- exams policies
drop policy if exists exams_select_rbac on public.exams;
create policy exams_select_rbac
    on public.exams for select
    to authenticated
    using (public.is_staff() or (public.is_parent_of_student(student_id) and deleted_at is null));

drop policy if exists exams_insert_rbac on public.exams;
create policy exams_insert_rbac
    on public.exams for insert
    to authenticated
    with check (public.is_admin() or public.has_permission('add_grades'));

drop policy if exists exams_update_rbac on public.exams;
create policy exams_update_rbac
    on public.exams for update
    to authenticated
    using (public.is_admin() or public.has_permission('add_grades'))
    with check (public.is_admin() or public.has_permission('add_grades'));

drop policy if exists exams_delete_admin on public.exams;
create policy exams_delete_admin
    on public.exams for delete
    to authenticated
    using (public.is_admin());

-- Lock payments strictly to append-only at RLS level too
drop policy if exists payments_update_admin on public.payments;
drop policy if exists payments_delete_admin on public.payments;

-- group_schedules policies
drop policy if exists group_schedules_select_staff on public.group_schedules;
create policy group_schedules_select_staff
    on public.group_schedules for select
    to authenticated
    using (public.is_staff());

drop policy if exists group_schedules_write_admin on public.group_schedules;
create policy group_schedules_write_admin
    on public.group_schedules for all
    to authenticated
    using (public.is_admin() or public.has_permission('manage_prices'))
    with check (public.is_admin() or public.has_permission('manage_prices'));

-- audit_logs policies (admin read-only; inserts come only from trigger)
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin
    on public.audit_logs for select
    to authenticated
    using (public.is_admin());

-- Revoke anon & grant authenticated
revoke all on table public.exams, public.group_schedules, public.audit_logs from anon;
revoke all on table public.student_attendance_totals from anon;

grant select, insert, update, delete on table public.exams, public.group_schedules to authenticated;
grant select on table public.audit_logs to authenticated;
grant select on table public.student_attendance_totals to authenticated;
revoke update, delete on table public.payments from authenticated;

-- Realtime for exams & group_schedules (NOT audit_logs)
alter table public.exams replica identity full;
alter table public.group_schedules replica identity full;

do $$
declare
    t text;
begin
    foreach t in array array['exams', 'group_schedules']
    loop
        begin
            execute format('alter publication supabase_realtime add table public.%I', t);
        exception when duplicate_object then
            null;
        end;
    end loop;
end $$;

commit;

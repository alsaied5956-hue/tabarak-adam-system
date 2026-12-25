-- ============================================================================
-- PHASE 3 — OFFLINE & SYNC MIGRATION (Additive, Idempotent & Reversible)
-- File: supabase/migrations/20261225_003_phase3_offline_sync.sql
--
-- Features:
--   1. Server-assigned monotonic sync cursor sequence (zero phone-clock trust).
--   2. sync_seq column + trigger on core synced tables (students, attendance_logs,
--      payments, exams, homework, group_schedules, chat_messages).
--   3. Idempotent sync_operations ledger (duplicate client_op_id UUID is safe).
--   4. sync_conflicts table for human-reviewable conflict resolution.
--   5. Strict RLS + explicit authenticated GRANTs + anon revoked.
-- ============================================================================

begin;

-- 1. Global monotonic server-assigned sync cursor (immune to phone clock skew)
create sequence if not exists public.sync_cursor_seq start with 1 increment by 1;

create or replace function public.assign_sync_seq()
returns trigger
language plpgsql
as $$
begin
    new.sync_seq := nextval('public.sync_cursor_seq');
    return new;
end;
$$;

-- 2. Add sync_seq + client_op_id (where missing) on every synced table
alter table public.students
    add column if not exists sync_seq bigint not null default 0,
    add column if not exists client_op_id uuid;
alter table public.attendance_logs
    add column if not exists sync_seq bigint not null default 0;
alter table public.payments
    add column if not exists sync_seq bigint not null default 0;
alter table public.exams
    add column if not exists sync_seq bigint not null default 0;
alter table public.homework
    add column if not exists sync_seq bigint not null default 0;
alter table public.chat_messages
    add column if not exists sync_seq bigint not null default 0,
    add column if not exists client_op_id uuid;
alter table public.group_schedules
    add column if not exists sync_seq bigint not null default 0;

create unique index if not exists idx_students_client_op_id on public.students(client_op_id) where client_op_id is not null;
create unique index if not exists idx_homework_client_op_id on public.homework(client_op_id) where client_op_id is not null;
create unique index if not exists idx_chat_client_op_id on public.chat_messages(client_op_id) where client_op_id is not null;

-- Cursor indexes for fast incremental delta pulls (zero full-table scans)
create index if not exists idx_students_sync_seq on public.students(sync_seq);
create index if not exists idx_attendance_sync_seq on public.attendance_logs(sync_seq);
create index if not exists idx_payments_sync_seq on public.payments(sync_seq);
create index if not exists idx_exams_sync_seq on public.exams(sync_seq);
create index if not exists idx_homework_sync_seq on public.homework(sync_seq);
create index if not exists idx_chat_sync_seq on public.chat_messages(sync_seq);
create index if not exists idx_group_schedules_sync_seq on public.group_schedules(sync_seq);

-- Backfill existing rows with unique monotonic cursors once (safe/idempotent)
update public.students set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.attendance_logs set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.payments set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.exams set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.homework set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.chat_messages set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;
update public.group_schedules set sync_seq = nextval('public.sync_cursor_seq') where sync_seq = 0;

-- Attach BEFORE INSERT OR UPDATE triggers so every mutation gets a fresh server cursor
drop trigger if exists trg_sync_seq_students on public.students;
create trigger trg_sync_seq_students before insert or update on public.students for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_attendance on public.attendance_logs;
create trigger trg_sync_seq_attendance before insert or update on public.attendance_logs for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_payments on public.payments;
create trigger trg_sync_seq_payments before insert on public.payments for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_exams on public.exams;
create trigger trg_sync_seq_exams before insert or update on public.exams for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_homework on public.homework;
create trigger trg_sync_seq_homework before insert or update on public.homework for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_chat on public.chat_messages;
create trigger trg_sync_seq_chat before insert or update on public.chat_messages for each row execute function public.assign_sync_seq();

drop trigger if exists trg_sync_seq_group_schedules on public.group_schedules;
create trigger trg_sync_seq_group_schedules before insert or update on public.group_schedules for each row execute function public.assign_sync_seq();

-- 3. Server-side idempotency ledger (duplicate UUID returns same confirmed record)
create table if not exists public.sync_operations (
    client_op_id uuid primary key,
    actor_user_id uuid default auth.uid(),
    device_id text not null,
    entity_type text not null,
    action text not null,
    record_id text,
    server_seq bigint,
    processed_at timestamptz not null default now()
);

create index if not exists idx_sync_operations_device_processed
    on public.sync_operations(device_id, processed_at desc);

-- 4. Conflicts table for human-in-the-loop resolution
create table if not exists public.sync_conflicts (
    id uuid primary key default uuid_generate_v4(),
    entity_type text not null,
    record_id text not null,
    client_op_id uuid,
    device_id text not null,
    base_server_seq bigint,
    current_server_seq bigint,
    local_payload jsonb not null,
    server_payload jsonb not null,
    reason text not null,
    status text not null default 'open' check (status in ('open', 'resolved_local', 'resolved_server', 'merged')),
    resolved_by uuid references auth.users(id) on delete set null,
    resolved_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists idx_sync_conflicts_status_created
    on public.sync_conflicts(status, created_at desc);

-- Helper RPC to fetch the latest server sync cursor (never uses client clock)
create or replace function public.get_latest_sync_cursor()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((select last_value from public.sync_cursor_seq), 0);
$$;

revoke all on function public.get_latest_sync_cursor() from public;
grant execute on function public.get_latest_sync_cursor() to authenticated;

-- 5. RLS & explicit grants
alter table public.sync_operations enable row level security;
alter table public.sync_conflicts enable row level security;

drop policy if exists sync_operations_select_staff on public.sync_operations;
create policy sync_operations_select_staff
    on public.sync_operations for select
    to authenticated
    using (public.is_staff());

drop policy if exists sync_operations_insert_staff on public.sync_operations;
create policy sync_operations_insert_staff
    on public.sync_operations for insert
    to authenticated
    with check (public.is_staff());

drop policy if exists sync_conflicts_select_staff on public.sync_conflicts;
create policy sync_conflicts_select_staff
    on public.sync_conflicts for select
    to authenticated
    using (public.is_staff());

drop policy if exists sync_conflicts_insert_staff on public.sync_conflicts;
create policy sync_conflicts_insert_staff
    on public.sync_conflicts for insert
    to authenticated
    with check (public.is_staff());

drop policy if exists sync_conflicts_update_admin on public.sync_conflicts;
create policy sync_conflicts_update_admin
    on public.sync_conflicts for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

revoke all on table public.sync_operations, public.sync_conflicts from anon;
revoke all on sequence public.sync_cursor_seq from anon;
grant usage, select on sequence public.sync_cursor_seq to authenticated;
grant select, insert on table public.sync_operations to authenticated;
grant select, insert, update on table public.sync_conflicts to authenticated;

commit;

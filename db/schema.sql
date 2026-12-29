-- Safe to run again at every start.
create table if not exists cases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('discharge', 'rejected')),
  patient_name text not null,
  hospital_name text not null,
  insurer_name text not null,
  claim_number text,
  language text not null default 'hi-IN',
  created_at timestamptz not null default now()
);

create table if not exists events (
  id bigint generated always as identity primary key,
  case_id uuid not null references cases(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  door text not null check (door in ('whatsapp', 'call', 'app', 'system')),
  body jsonb not null
);
create index if not exists events_case on events (case_id, id);

-- Events are added, never edited. Deleting a whole case is allowed: families can ask for that.
create or replace function events_no_update() returns trigger language plpgsql as $$
begin raise exception 'events cannot be edited'; end $$;
create or replace trigger events_no_update before update on events for each row execute function events_no_update();

create or replace function events_notify() returns trigger language plpgsql as $$
begin perform pg_notify('case_events', new.case_id::text); return null; end $$;
create or replace trigger events_notify after insert on events for each row execute function events_notify();

create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  desk text not null check (desk in ('hospital', 'insurer')),
  phone text not null,
  token text not null unique,
  status text not null default 'placing' check (status in ('placing', 'active', 'ended')),
  attempt_id text unique,
  interaction_id text,
  placed_at timestamptz not null default now(),
  ended_at timestamptz
);
-- One open call per desk, so a double tap cannot ring someone twice.
create unique index if not exists calls_one_open on calls (case_id, desk) where status <> 'ended';

-- WhatsApp ------------------------------------------------------------------
alter table cases drop constraint if exists cases_kind_check;
alter table cases add constraint cases_kind_check check (kind in ('new', 'stay', 'discharge', 'rejected'));
alter table cases add column if not exists told_event bigint not null default 0;

create table if not exists people (
  phone text primary key,
  asked_at timestamptz,
  consent_at timestamptz,
  language text,
  script text,
  case_id uuid references cases(id) on delete set null,
  last_said text not null default '',
  last_voice boolean not null default false,
  last_in timestamptz not null default now()
);

create table if not exists members (
  case_id uuid not null references cases(id) on delete cascade,
  phone text not null references people(phone) on delete cascade,
  primary key (case_id, phone)
);

-- Photos, PDFs and voice notes.
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists files_case on files (case_id);

-- Each message once, by Meta's own id. 'held' means the person has not agreed yet, so it is not read.
create table if not exists inbox (
  id text primary key,
  phone text not null,
  at timestamptz not null default now(),
  body jsonb,
  state text not null default 'new' check (state in ('new', 'held', 'done')),
  tries int not null default 0
);
create index if not exists inbox_open on inbox (phone, at) where state <> 'done';

-- The claim check --------------------------------------------------------------
-- The full text of each policy, so every clause we quote can be checked against it.
create table if not exists policy_pages (
  file_id uuid not null references files(id) on delete cascade,
  page int not null,
  text text not null,
  primary key (file_id, page)
);

-- People and sign-in -----------------------------------------------------------
alter table members add column if not exists role text not null default 'approve' check (role in ('approve', 'view'));
alter table members add column if not exists name text not null default '';
alter table members add column if not exists id uuid not null default gen_random_uuid();
alter table cases add column if not exists sample boolean not null default false;
-- Calls ------------------------------------------------------------------------
alter table calls add column if not exists transcript jsonb;
alter table calls add column if not exists seconds int;

-- Signing in from the website ---------------------------------------------------
alter table people add column if not exists name text not null default '';
-- We text a code to the number. Only a keyed hash of it is kept.
drop table if exists logins;
drop table if exists links;
create table if not exists codes (
  phone text primary key,
  hash text not null,
  tries int not null default 0,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Accounts and limits --------------------------------------------------------------
-- Sessions made before this moment no longer count.
alter table people add column if not exists signed_out_before timestamptz;
-- Calls per day in India, for each claim and each person. People are kept as a keyed hash, so the count outlives a deleted account without naming anyone.
create table if not exists call_days (
  key text not null,
  day date not null,
  used int not null default 0,
  primary key (key, day)
);

-- When this person last wrote to us on WhatsApp. Empty means never, and then we never write to them there.
alter table people alter column last_in drop default;
alter table people alter column last_in drop not null;

-- Both desks on one phone: the second waits here until the first call is over.
create table if not exists call_queue (
  case_id uuid not null references cases(id) on delete cascade,
  desk text not null check (desk in ('hospital', 'insurer')),
  phone text not null,
  by_phone text references people(phone) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (case_id, desk)
);

-- The conversation, one per person, whether they wrote in the app or on WhatsApp.
create table if not exists chats (
  id bigint generated always as identity primary key,
  phone text not null references people(phone) on delete cascade,
  case_id uuid references cases(id) on delete cascade,
  at timestamptz not null default now(),
  mine boolean not null,
  kind text not null default 'text' check (kind in ('text', 'voice', 'paper')),
  text text not null default '',
  language text,
  buttons jsonb not null default '[]',
  file_id uuid references files(id) on delete cascade,
  -- It repeats something from a paper or voice note, so it goes when they are deleted.
  from_files boolean not null default false
);
-- What is left of a line after they clear the chat: no words and no file, only that a message was sent, for the hourly limit.
alter table chats add column if not exists cleared boolean not null default false;
create index if not exists chats_phone on chats (phone, id);
create or replace function chats_notify() returns trigger language plpgsql as $$
begin perform pg_notify('case_events', 'chat:' || coalesce(new.phone, old.phone)); return null; end $$;
create or replace trigger chats_notify after insert or delete on chats for each row execute function chats_notify();

-- We ask for the health card once per claim, and never hold anything up for it.
alter table cases add column if not exists card_asked boolean not null default false;

-- Hound mode: the insurer's phone we keep ringing. Whether it is on, and why, is in the timeline.
alter table cases add column if not exists hound_phone text;

-- With many people: finding someone's claims, a claim's calls, and the promises that may have run out.
create index if not exists members_phone on members (phone);
create index if not exists calls_case on calls (case_id);
create index if not exists events_answers on events (case_id) where body->>'type' = 'call.answer';

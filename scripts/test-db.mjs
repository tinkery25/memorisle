#!/usr/bin/env node
// Postgres function tests for the Memorisle RPCs and RLS policies.
//
// Starts a disposable Supabase Postgres container, applies every migration in
// supabase/migrations, re-applies the newest migration twice to prove it is
// idempotent, then runs every supabase/tests/*.test.sql file. Requires a
// running Docker engine (Docker Desktop locally). No host ports are published.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const migrationsDir = join(root, 'supabase', 'migrations');
const testsDir = join(root, 'supabase', 'tests');
const image = process.env.MEMORISLE_TEST_PG_IMAGE ?? 'public.ecr.aws/supabase/postgres:17.12.0.002';
const container = `memorisle-db-test-${process.pid}`;
const database = 'memorisle_test';

/** Minimal Supabase platform shims for a bare Supabase Postgres container. */
const platformShim = `
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email varchar unique,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  allowed_mime_types text[],
  file_size_limit bigint
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text,
  owner uuid,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text)
returns text[] language sql immutable
as $$ select string_to_array(name, '/') $$;

-- Present on hosted Supabase projects; migration 015 revokes EXECUTE on it.
create or replace function public.rls_auto_enable()
returns event_trigger language plpgsql
as $$ begin end $$;
`;

function run(command, args, { input, allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${command} ${args.join(' ')} failed (exit ${result.status})\n${detail}`);
  }
  return result;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function psql(sql, { quiet = true, allowFailure = false } = {}) {
  const args = ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', database, '-X', '-v', 'ON_ERROR_STOP=1'];
  if (quiet) args.push('-q');
  args.push('-f', '-');
  return run('docker', args, { input: sql, allowFailure });
}

function log(message) {
  process.stdout.write(`${message}\n`);
}

async function main() {
  const version = run('docker', ['version', '--format', '{{.Server.Version}}'], { allowFailure: true });
  if (version.status !== 0) {
    throw new Error('Docker is not running. Start Docker Desktop (or point DOCKER_HOST at an engine) to run npm run test:db.');
  }

  let started = false;
  try {
    run('docker', ['rm', '-f', container], { allowFailure: true });
    log(`Starting ${image} as ${container}...`);
    run('docker', ['run', '--name', container, '-e', 'POSTGRES_PASSWORD=postgres', '-d', image]);
    started = true;

    // The supabase/postgres entrypoint starts a temporary server for its init
    // pass, shuts it down, then starts the real one. A single pg_isready can
    // catch the init server and fail moments later, so confirm a query still
    // succeeds after a short pause.
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const probe = run(
        'docker',
        ['exec', container, 'psql', '-U', 'postgres', '-X', '-Atc', 'select 1'],
        { allowFailure: true },
      );
      if (probe.status === 0 && probe.stdout.trim() === '1') {
        await sleep(1500);
        const confirm = run(
          'docker',
          ['exec', container, 'psql', '-U', 'postgres', '-X', '-Atc', 'select 1'],
          { allowFailure: true },
        );
        if (confirm.status === 0 && confirm.stdout.trim() === '1') {
          ready = true;
          break;
        }
      }
      await sleep(500);
    }
    if (!ready) throw new Error('The test Postgres container did not become ready in time.');

    run('docker', ['exec', container, 'psql', '-U', 'postgres', '-q', '-c', `create database ${database}`]);
    psql(platformShim);

    const migrationFiles = readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    for (const name of migrationFiles) {
      psql(readFileSync(join(migrationsDir, name), 'utf8'));
    }
    log(`Applied ${migrationFiles.length} migrations (${migrationFiles[0]} .. ${migrationFiles.at(-1)}).`);

    const newest = migrationFiles.at(-1);
    const newestSql = readFileSync(join(migrationsDir, newest), 'utf8');
    psql(newestSql);
    psql(newestSql);
    log(`Re-applied ${newest} twice: idempotent.`);

    const testFiles = readdirSync(testsDir).filter((name) => name.endsWith('.test.sql')).sort();
    if (testFiles.length === 0) throw new Error('No SQL function tests found in supabase/tests.');
    for (const name of testFiles) {
      const result = psql(readFileSync(join(testsDir, name), 'utf8'), { allowFailure: true });
      const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
      if (result.status !== 0) {
        if (output) log(output);
        throw new Error(`${name} failed`);
      }
      log(output);
      log(`SQL function tests passed: ${name}`);
    }
  } finally {
    if (started && !process.env.MEMORISLE_KEEP_TEST_DB) {
      run('docker', ['rm', '-f', container], { allowFailure: true });
    } else if (started) {
      log(`Keeping container ${container} (MEMORISLE_KEEP_TEST_DB is set).`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

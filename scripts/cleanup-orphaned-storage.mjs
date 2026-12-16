#!/usr/bin/env node
/**
 * Finds (and optionally removes) uploads whose owner no longer exists.
 *
 * Deleting an account in the app runs the `delete-account` Edge Function,
 * which clears Storage before deleting the rows. Deleting a user straight
 * from the Supabase dashboard, or via the Admin API/SQL, bypasses that
 * function and leaves the files under `documents/<user-id>/...` behind.
 *
 * Usage (PowerShell):
 *   $env:SUPABASE_URL = "https://<project-ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<service_role key>"   # never commit or paste in chat
 *   node scripts/cleanup-orphaned-storage.mjs              # report only
 *   node scripts/cleanup-orphaned-storage.mjs --delete     # actually delete
 *
 * The service role key is required because the script lists Auth users and
 * deletes Storage objects. Run it against one project at a time and read the
 * report before adding --delete.
 */

const URL_BASE = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const DELETE = process.argv.includes('--delete');
const BUCKET = 'documents';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 1000;

if (!URL_BASE || !KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}

const headers = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
};

async function request(path, init = {}) {
  const response = await fetch(`${URL_BASE}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status} ${detail.slice(0, 200)}`);
  }
  return response.json();
}

/** Every account id in Auth, across all pages. */
async function listUserIds() {
  const ids = new Set();
  for (let page = 1; page < 1000; page += 1) {
    const data = await request(`/auth/v1/admin/users?page=${page}&per_page=${PAGE}`);
    const users = Array.isArray(data?.users) ? data.users : [];
    for (const user of users) if (typeof user?.id === 'string') ids.add(user.id.toLowerCase());
    if (users.length < PAGE) break;
  }
  return ids;
}

/** Top-level entries of the bucket (one folder per uploader). */
async function listRoot() {
  const entries = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await request(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      body: JSON.stringify({ prefix: '', limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    const rows = Array.isArray(page) ? page : [];
    entries.push(...rows);
    if (rows.length < PAGE) break;
  }
  return entries;
}

/** Every file path under a folder prefix. */
async function listFiles(prefix) {
  const files = [];
  const folders = [prefix];
  while (folders.length) {
    const current = folders.pop();
    for (let offset = 0; ; offset += PAGE) {
      const page = await request(`/storage/v1/object/list/${BUCKET}`, {
        method: 'POST',
        body: JSON.stringify({ prefix: current, limit: PAGE, offset }),
      });
      const rows = Array.isArray(page) ? page : [];
      for (const row of rows) {
        const path = `${current}/${row.name}`;
        // Folders come back without an object id; files have one.
        if (row.id) files.push(path);
        else folders.push(path);
      }
      if (rows.length < PAGE) break;
    }
  }
  return files;
}

async function remove(paths) {
  let removed = 0;
  for (let index = 0; index < paths.length; index += 100) {
    const batch = paths.slice(index, index + 100);
    const result = await request(`/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: batch }),
    });
    removed += Array.isArray(result) ? result.length : batch.length;
  }
  return removed;
}

const userIds = await listUserIds();
const root = await listRoot();
console.log(`Accounts: ${userIds.size}. Top-level entries in ${BUCKET}: ${root.length}.`);

const otherEntries = root.filter((entry) => !UUID.test(String(entry.name))).map((entry) => entry.name);
if (otherEntries.length) {
  console.log(`Skipped (not a user folder): ${otherEntries.join(', ')}`);
}

const orphanFolders = root
  .map((entry) => String(entry.name))
  .filter((name) => UUID.test(name) && !userIds.has(name.toLowerCase()));

if (!orphanFolders.length) {
  console.log('No orphaned upload folders — Storage is clean.');
  process.exit(0);
}

let totalFiles = 0;
for (const folder of orphanFolders) {
  const files = await listFiles(folder);
  totalFiles += files.length;
  console.log(`${DELETE ? 'Deleting' : 'Would delete'} ${folder}: ${files.length} file${files.length === 1 ? '' : 's'}`);
  if (DELETE && files.length) {
    const removed = await remove(files);
    console.log(`  removed ${removed}`);
  }
}

if (DELETE) {
  console.log(`Done. Removed ${totalFiles} orphaned file${totalFiles === 1 ? '' : 's'} from ${orphanFolders.length} folder${orphanFolders.length === 1 ? '' : 's'}.`);
} else {
  console.log(`Found ${totalFiles} orphaned file${totalFiles === 1 ? '' : 's'} in ${orphanFolders.length} folder${orphanFolders.length === 1 ? '' : 's'}. Re-run with --delete to remove them.`);
}

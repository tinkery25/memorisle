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
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<secret key or legacy service_role JWT>"
 *   node scripts/cleanup-orphaned-storage.mjs              # report only
 *   node scripts/cleanup-orphaned-storage.mjs --delete     # actually delete
 *
 * If the Auth Admin API rejects the key, run `select id from auth.users;` in
 * the Supabase SQL editor, save the result to a text file and pass it instead:
 *
 *   node scripts/cleanup-orphaned-storage.mjs --users-from active-users.txt
 *
 * Never commit the key or paste it into chat. The script never prints it.
 */

import { readFileSync } from 'node:fs';

const BUCKET = 'documents';
const UUID_EXACT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Supabase Storage's own default page size. Asking for 100 and stopping on a
// short page avoids an extra "empty" request after the last page.
const LIST_LIMIT = 100;
const BATCH = 100;
const MAX_PAGES = 100000;

const args = process.argv.slice(2);
const DELETE = args.includes('--delete');
const HELP = args.includes('--help') || args.includes('-h');
const usersFromIndex = args.indexOf('--users-from');
const usersFrom =
  usersFromIndex >= 0 ? args[usersFromIndex + 1] : null;

function cleanEnv(name) {
  let value = (process.env[name] ?? '').trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function decodeJwtPayload(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

function describeKey(key) {
  if (key.startsWith('sb_publishable_')) {
    return {
      label: 'publishable key (sb_publishable_...)',
      problem:
        'That is the publishable key, which is meant for browsers. It cannot list Auth users or delete Storage objects. ' +
        'Use the Secret key (starts with sb_secret_...) or the legacy service_role JWT from Project Settings -> API keys.',
    };
  }
  if (key.startsWith('sb_secret_')) {
    return { label: 'secret key (sb_secret_...)', problem: null };
  }
  const payload = decodeJwtPayload(key);
  if (payload) {
    const role = typeof payload.role === 'string' ? payload.role : '(no role claim)';
    if (role !== 'service_role') {
      return {
        label: `JWT with role "${role}"`,
        problem:
          `That JWT has role "${role}", not "service_role". The anon/publishable key cannot use the Auth Admin API ` +
          'or delete other users\' files. Copy the service_role key from Project Settings -> API keys ' +
          '(the Legacy API keys section if your project still lists it there).',
      };
    }
    return { label: 'legacy JWT with role "service_role"', problem: null };
  }
  return {
    label: 'unrecognised key format',
    problem:
      'The key is neither a Supabase secret key (sb_secret_...) nor a service_role JWT. ' +
      'Copy the Secret key or the legacy service_role JWT from Project Settings -> API keys.',
  };
}

function printHelp() {
  console.log(`Remove uploads in the "${BUCKET}" bucket whose Auth user no longer exists.

Environment:
  SUPABASE_URL               https://<project-ref>.supabase.co
  SUPABASE_SERVICE_ROLE_KEY  Secret key (sb_secret_...) or legacy service_role JWT

Options:
  --delete                   Actually delete files (default is a read-only report)
  --users-from <file>        Read active user ids from a file instead of Auth Admin
                             (for example the output of: select id from auth.users;)
  --help                     Show this message

Run against one project at a time (dev first) and read the report before --delete.`);
}

const URL_BASE = cleanEnv('SUPABASE_URL').replace(/\/+$/, '');
const KEY = cleanEnv('SUPABASE_SERVICE_ROLE_KEY');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Supabase Storage occasionally answers 500 "InternalError" for a normal list
// request. Reads and deletes here are safe to repeat, so retry transient
// failures with a short backoff before giving up.
const RETRY_DELAYS = [800, 2000, 4000, 8000];
const RETRY_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const request = async (path, init = {}) => {
  const method = init.method ?? 'GET';
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try {
      response = await fetch(`${URL_BASE}${path}`, {
        ...init,
        headers: {
          apikey: KEY,
          Authorization: `Bearer ${KEY}`,
          'Content-Type': 'application/json',
          // No keep-alive pool: on Windows, Node 24 can abort during shutdown
          // while pooled fetch sockets are still closing.
          Connection: 'close',
          ...(init.headers ?? {}),
        },
      });
    } catch (error) {
      if (attempt >= RETRY_DELAYS.length) {
        throw new Error(`${method} ${path} could not connect: ${error instanceof Error ? error.message : String(error)}`);
      }
      const delay = RETRY_DELAYS[attempt];
      console.error(`${method} ${path} could not connect; retrying in ${delay / 1000}s (retry ${attempt + 1}/${RETRY_DELAYS.length})...`);
      await sleep(delay);
      continue;
    }

    const text = await response.text();
    if (response.ok) {
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }

    const message = `${method} ${path} -> HTTP ${response.status} ${text.slice(0, 220)}`;
    if (!RETRY_STATUSES.has(response.status) || attempt >= RETRY_DELAYS.length) {
      throw new HttpError(response.status, message);
    }
    const delay = RETRY_DELAYS[attempt];
    console.error(
      `Supabase answered HTTP ${response.status} for ${method} ${path}; retrying in ${delay / 1000}s (retry ${attempt + 1}/${RETRY_DELAYS.length})...`,
    );
    await sleep(delay);
  }
};

/**
 * Every account id in Auth. Pages until the server returns an empty page, so
 * a server-side cap on per_page cannot make the script stop early and mistake
 * the remaining accounts for orphans.
 */
async function listUserIds() {
  const ids = new Set();
  let page = 1;
  for (; page <= MAX_PAGES; page += 1) {
    const data = await request(`/auth/v1/admin/users?page=${page}&per_page=1000`);
    const users = Array.isArray(data?.users) ? data.users : [];
    for (const user of users) if (typeof user?.id === 'string') ids.add(user.id.toLowerCase());
    if (!users.length) return ids;
  }
  throw new Error('Stopped paging Auth users after too many pages.');
}

function readUserIdsFromFile(file) {
  const text = readFileSync(file, 'utf8');
  const ids = new Set();
  for (const match of text.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)) {
    ids.add(match[0].toLowerCase());
  }
  if (!ids.size) {
    throw new Error(`No user ids found in ${file}. Put one uuid per line (or the raw SQL output) in that file.`);
  }
  return ids;
}

/** One page of bucket entries; offset always advances by what came back. */
async function listPage(prefix, offset) {
  const data = await request(`/storage/v1/object/list/${BUCKET}`, {
    method: 'POST',
    body: JSON.stringify({ prefix, limit: LIST_LIMIT, offset, sortBy: { column: 'name', order: 'asc' } }),
  });
  return Array.isArray(data) ? data : [];
}

async function listAll(prefix) {
  const rows = [];
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const chunk = await listPage(prefix, offset);
    rows.push(...chunk);
    if (chunk.length < LIST_LIMIT) break;
    offset += chunk.length;
  }
  return rows;
}

/** Every file path under a folder prefix, descending into nested folders. */
async function listFiles(prefix) {
  const files = [];
  const folders = [prefix];
  while (folders.length) {
    const current = folders.pop();
    const rows = await listAll(current);
    for (const row of rows) {
      const path = `${current}/${row.name}`;
      // Folders come back without an object id; files have one.
      if (row.id) files.push(path);
      else folders.push(path);
    }
  }
  return files;
}

async function remove(paths) {
  let removed = 0;
  for (let index = 0; index < paths.length; index += BATCH) {
    const batch = paths.slice(index, index + BATCH);
    const result = await request(`/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: batch }),
    });
    removed += Array.isArray(result) ? result.length : batch.length;
  }
  return removed;
}

async function main() {
  if (HELP) {
    printHelp();
    return;
  }
  if (!URL_BASE || !KEY) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (see --help).');
    process.exitCode = 1;
    return;
  }
  if (!URL_BASE.startsWith('https://') && !URL_BASE.startsWith('http://127.0.0.1')) {
    console.error(`SUPABASE_URL should start with https:// (for example https://<project-ref>.supabase.co). Got "${URL_BASE}".`);
    process.exitCode = 1;
    return;
  }

  const keyInfo = describeKey(KEY);
  console.log(`Key detected: ${keyInfo.label}.`);
  if (keyInfo.problem) {
    console.error(keyInfo.problem);
    process.exitCode = 1;
    return;
  }

  let userIds;
  if (usersFrom) {
    userIds = readUserIdsFromFile(usersFrom);
    console.log(`Active accounts: ${userIds.size} (read from ${usersFrom}).`);
  } else {
    try {
      userIds = await listUserIds();
    } catch (error) {
      if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
        console.error(
          'Supabase rejected the request to the Auth Admin API. The Storage API may still accept this key, ' +
            'so either:\n' +
            '  1. use the legacy service_role JWT from Project Settings -> API keys (Legacy API keys), or\n' +
            '  2. run `select id from auth.users;` in the SQL editor, save the output to active-users.txt and rerun with\n' +
            '     --users-from active-users.txt\n' +
            `Details: ${error.message}`,
        );
        process.exitCode = 1;
        return;
      }
      throw error;
    }
    console.log(`Accounts: ${userIds.size}.`);
  }

  let root;
  try {
    root = await listAll('');
  } catch (error) {
    if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
      console.error(
        `Supabase rejected the Storage request with this key. Use the Secret key (sb_secret_...) or the legacy ` +
          `service_role JWT from Project Settings -> API keys. Details: ${error.message}`,
      );
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  console.log(`Top-level entries in ${BUCKET}: ${root.length}.`);
  const otherEntries = root
    .map((entry) => String(entry.name))
    .filter((name) => !UUID_EXACT.test(name));
  if (otherEntries.length) {
    console.log(`Skipped (not a user folder): ${otherEntries.join(', ')}`);
  }

  const orphanFolders = root
    .map((entry) => String(entry.name))
    .filter((name) => UUID_EXACT.test(name) && !userIds.has(name.toLowerCase()));

  if (!orphanFolders.length) {
    console.log('No orphaned upload folders - Storage is clean.');
    return;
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
    console.log(
      `Done. Removed ${totalFiles} orphaned file${totalFiles === 1 ? '' : 's'} from ${orphanFolders.length} folder${orphanFolders.length === 1 ? '' : 's'}.`,
    );
  } else {
    console.log(
      `Found ${totalFiles} orphaned file${totalFiles === 1 ? '' : 's'} in ${orphanFolders.length} folder${orphanFolders.length === 1 ? '' : 's'}. Re-run with --delete to remove them.`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  if (error instanceof HttpError && error.status >= 500) {
    console.error(
      'Supabase returned a server error (5xx). This is usually temporary: wait a moment and rerun the same command. ' +
        'It is safe to repeat - files already removed are skipped and the remaining orphaned folders are picked up again.',
    );
  }
  process.exitCode = 1;
});

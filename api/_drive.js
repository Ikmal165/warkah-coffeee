// Shared helpers: Google Drive access (OAuth refresh token, drive.file scope) + event keys.
import { createHmac, timingSafeEqual } from 'node:crypto';

const DRIVE = 'https://www.googleapis.com/drive/v3';

export const isSlug = (s) => typeof s === 'string' && /^[a-z0-9-]{1,40}$/.test(s);
export const isUuid = (s) => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s);

// ---------- keys ----------
// Every key is derived from ONE secret (EVENT_SECRET), so nothing is stored per event
// and nothing needs copying: the admin page asks /api/admin for an event's keys.
//   upload = in the QR on the tables (guests' phones may upload, nothing else)
//   couple = private gallery link for the bride & groom (list + download all videos)
const secret = () => process.env.EVENT_SECRET || '';
export const configured = () => secret().length >= 16;

export function deriveKey(role, slug) {
  const h = createHmac('sha256', secret()).update(`${role}:${slug}`).digest('hex');
  return role === 'upload' ? h.slice(0, 20) : h.slice(0, 32);
}

function safeEq(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && timingSafeEqual(A, B);
}

/** Returns 'couple' | 'upload' | null */
export function keyRole(slug, key) {
  if (!configured() || typeof key !== 'string' || !key) return null;
  for (const role of ['couple', 'upload']) {
    if (safeEq(deriveKey(role, slug), key)) return role;
  }
  return null;
}

export const isAdmin = (key) =>
  (process.env.ADMIN_KEY || '').length >= 8 && typeof key === 'string' && safeEq(process.env.ADMIN_KEY, key);

/** Kill switch: CLOSED_EVENTS=demo,other-event stops new uploads without touching anything else. */
export const isClosed = (slug) =>
  (process.env.CLOSED_EVENTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).includes(slug);

// ---------- auth ----------
let tok = { v: null, exp: 0 };

export async function accessToken() {
  if (tok.v && Date.now() < tok.exp) return tok.v;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN || '',
      grant_type: 'refresh_token',
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google token error ${r.status}: ${j.error_description || j.error || ''}`);
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return tok.v;
}

export async function gapi(url, init = {}) {
  const t = await accessToken();
  return fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.headers || {}) } });
}

async function gjson(url, init) {
  const r = await gapi(url, init);
  if (!r.ok) throw new Error(`Drive ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

// ---------- folders ----------
const folderCache = new Map();

async function findOrCreateFolder(name, parent) {
  const key = `${parent}/${name}`;
  if (folderCache.has(key)) return folderCache.get(key);
  const safe = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `mimeType='application/vnd.google-apps.folder' and name='${safe}' and '${parent}' in parents and trashed=false`;
  const list = await gjson(`${DRIVE}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`);
  let id = list.files?.[0]?.id;
  if (!id) {
    const c = await gjson(`${DRIVE}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }),
    });
    id = c.id;
  }
  folderCache.set(key, id);
  return id;
}

export async function eventFolder(slug) {
  const root = await findOrCreateFolder(process.env.DRIVE_ROOT_NAME || 'Wish Booth', 'root');
  return findOrCreateFolder(slug, root);
}

// ---------- files ----------
const FILE_FIELDS = 'id,name,mimeType,size,createdTime,appProperties';

export async function findByVid(slug, vid) {
  const folder = await eventFolder(slug);
  const q = `'${folder}' in parents and appProperties has { key='vid' and value='${vid}' } and trashed=false`;
  const j = await gjson(`${DRIVE}/files?${new URLSearchParams({ q, fields: `files(${FILE_FIELDS})`, pageSize: '1' })}`);
  return j.files?.[0] || null;
}

export async function listVideos(slug) {
  const folder = await eventFolder(slug);
  const q = `'${folder}' in parents and trashed=false and mimeType contains 'video/'`;
  const out = [];
  let pageToken;
  do {
    const p = new URLSearchParams({
      q,
      orderBy: 'createdTime',
      pageSize: '200',
      fields: `nextPageToken,files(${FILE_FIELDS})`,
      ...(pageToken ? { pageToken } : {}),
    });
    const j = await gjson(`${DRIVE}/files?${p}`);
    out.push(...(j.files || []));
    pageToken = j.nextPageToken;
  } while (pageToken && out.length < 1000);
  return out;
}

export async function fileInEvent(slug, id) {
  const r = await gapi(`${DRIVE}/files/${id}?fields=${FILE_FIELDS},parents,trashed`);
  if (!r.ok) return null;
  const f = await r.json();
  const folder = await eventFolder(slug);
  return !f.trashed && f.parents?.includes(folder) ? f : null;
}

export const DRIVE_FILES = `${DRIVE}/files`;
export const folderUrl = (id) => `https://drive.google.com/drive/folders/${id}`;

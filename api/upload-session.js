// POST { event, key, vid, mime, size, guest, createdAt }
// Creates a Google Drive *resumable upload session* and returns its URL.
// The guest's phone then PUTs the video straight to Google (bypasses Vercel's 4.5MB body limit).
import { configured, eventFolder, findByVid, gapi, isClosed, isSlug, isUuid, keyRole } from './_drive.js';

const MIME_EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const MAX_BYTES = 150 * 1024 * 1024;

const clean = (s) => [...String(s || '').replace(/[\u0000-\u001f\u007f]/g, '')].slice(0, 30).join('').trim();
const fileSafe = (s) => s.normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'guest';

function stamp(ts) {
  const t = Number.isFinite(ts) && Math.abs(Date.now() - ts) < 3 * 864e5 ? ts : Date.now();
  // Malaysia time (UTC+8) so files sort in the order guests recorded them
  return new Date(t + 8 * 36e5).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  res.setHeader('Cache-Control', 'no-store');

  const { event, key, vid, mime, size, guest, createdAt } = req.body || {};
  if (!configured()) return res.status(500).json({ error: 'not configured' });
  if (!isSlug(event)) return res.status(404).json({ error: 'unknown event' });
  if (keyRole(event, key) !== 'upload') return res.status(403).json({ error: 'bad key' });
  if (isClosed(event)) return res.status(403).json({ error: 'closed' });
  if (!isUuid(vid)) return res.status(400).json({ error: 'bad vid' });
  if (!MIME_EXT[mime]) return res.status(400).json({ error: 'bad mime' });
  if (!(size > 0 && size <= MAX_BYTES)) return res.status(400).json({ error: 'bad size' });

  try {
    // Idempotent: if an earlier attempt already finished, don't upload twice.
    if (await findByVid(event, vid)) return res.json({ done: true });

    const folder = await eventFolder(event);
    const guestName = clean(guest);
    const name = `${stamp(Number(createdAt))}_${fileSafe(guestName)}_${vid.slice(0, 8)}.${MIME_EXT[mime]}`;

    const headers = {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mime,
      'X-Upload-Content-Length': String(size),
    };
    // Passing the page origin makes Google's session URL accept browser (CORS) uploads.
    if (req.headers.origin) headers.Origin = req.headers.origin;

    const r = await gapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name, parents: [folder], mimeType: mime, appProperties: { vid, guest: guestName } }),
    });
    const uploadUrl = r.headers.get('location');
    if (!r.ok || !uploadUrl) {
      return res.status(502).json({ error: 'drive', detail: (await r.text()).slice(0, 200) });
    }
    return res.json({ uploadUrl });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server' });
  }
}

// GET /api/admin                 (header x-admin-key) -> { ok: true }   (login check)
// GET /api/admin?event=<slug>    (header x-admin-key) -> keys for that event + live numbers
// The admin page uses this to build the table QR and the couple's gallery link.
import { configured, deriveKey, eventFolder, folderUrl, isAdmin, isClosed, isSlug, listVideos } from './_drive.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured() || (process.env.ADMIN_KEY || '').length < 8) return res.status(500).json({ error: 'not configured' });
  if (!isAdmin(req.headers['x-admin-key'])) return res.status(403).json({ error: 'bad admin key' });

  const { event } = req.query;
  if (!event) return res.json({ ok: true });
  if (!isSlug(event)) return res.status(400).json({ error: 'bad event' });

  try {
    const folder = await eventFolder(event); // creates the Drive folder the first time
    const videos = await listVideos(event);
    return res.json({
      event,
      uploadKey: deriveKey('upload', event),
      coupleKey: deriveKey('couple', event),
      count: videos.length,
      folderUrl: folderUrl(folder),
      closed: isClosed(event),
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server' });
  }
}

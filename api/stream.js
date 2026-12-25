// GET /api/stream?event=&vid=[&download=1]          -> a guest's own video
// GET /api/stream?event=&id=&key=[&download=1]      -> any video of the event (couple key)
// Proxies Google Drive and honours Range requests (Safari needs these to play video).
import { Readable } from 'node:stream';
import { DRIVE_FILES, configured, fileInEvent, findByVid, gapi, isSlug, isUuid, keyRole } from './_drive.js';

export default async function handler(req, res) {
  const { event, vid, id, key, download } = req.query;
  if (!configured() || !isSlug(event)) return res.status(404).end();

  try {
    let file = null;
    if (vid) {
      if (!isUuid(vid)) return res.status(400).end();
      file = await findByVid(event, vid);
    } else if (id && /^[\w-]{10,100}$/.test(id)) {
      if (keyRole(event, key) !== 'couple') return res.status(403).end();
      file = await fileInEvent(event, id);
    }
    if (!file) return res.status(404).end();

    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    const r = await gapi(`${DRIVE_FILES}/${file.id}?alt=media`, { headers });
    if (!(r.status === 200 || r.status === 206)) return res.status(r.status === 416 ? 416 : 502).end();

    res.status(r.status);
    res.setHeader('Content-Type', file.mimeType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');
    for (const h of ['content-length', 'content-range']) {
      const v = r.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (download) res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);

    req.on('close', () => r.body?.cancel?.().catch(() => {}));
    Readable.fromWeb(r.body).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).end();
  }
}

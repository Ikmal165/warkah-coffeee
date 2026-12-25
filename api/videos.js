// GET /api/videos?event=&vid=   -> metadata of ONE video (a guest's own link; the random vid is the secret)
// GET /api/videos?event=&key=   -> every video of the event (couple key only)
import { configured, findByVid, isSlug, isUuid, keyRole, listVideos } from './_drive.js';

const shape = (f) => ({
  id: f.id,
  vid: f.appProperties?.vid || null,
  guest: f.appProperties?.guest || '',
  createdTime: f.createdTime,
  mime: f.mimeType,
  size: Number(f.size || 0),
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { event, vid, key } = req.query;
  if (!configured()) return res.status(500).json({ error: 'not configured' });
  if (!isSlug(event)) return res.status(404).json({ error: 'unknown event' });

  try {
    if (vid) {
      if (!isUuid(vid)) return res.status(400).json({ error: 'bad vid' });
      const f = await findByVid(event, vid);
      if (!f) return res.status(404).json({ error: 'not found' });
      const { id, ...own } = shape(f); // never expose the Drive id on a guest link
      return res.json({ video: own });
    }

    if (keyRole(event, key) !== 'couple') return res.status(403).json({ error: 'bad key' });
    const files = await listVideos(event);
    return res.json({ count: files.length, videos: files.map(shape) });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'server' });
  }
}

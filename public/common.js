// Tiny helper shared by /watch and /gallery: reads ?event= and applies the event theme.
(function () {
  const q = new URLSearchParams(location.search);
  const slug = (q.get('event') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const map = { bg: '--bg', ink: '--ink', accent: '--accent', accentInk: '--accent-ink', fontDisplay: '--display', fontBody: '--body' };

  async function loadEvent() {
    try {
      const r = await fetch(`/events/${slug}.json`);
      if (r.ok) {
        const c = await r.json();
        for (const k in map) if (c.theme && c.theme[k]) document.documentElement.style.setProperty(map[k], c.theme[k]);
        return c;
      }
    } catch {}
    return {};
  }
  window.WB = { q, slug, loadEvent };
})();

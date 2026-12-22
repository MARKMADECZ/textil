// Zrušené modely: adresa, která už byla veřejná a z katalogu zmizela, nesmí končit chybou 404.
// Porovná nasazenou sitemapu a retired.json s novým webem a na chybějící adresy dá přesměrování na nejbližší
// existující přehled (značka → kategorie → úvod). Seznam se přenáší v retired.json; vrátí-li se model, vypadne z něj.
const fs = require('fs'), path = require('path');
const OUT = process.env.OUT || '_site';
const BASE = (process.env.BASE || 'https://textil.markmade.cz').replace(/\/$/, '');
// adresy zmizelé před zavedením seznamu, na které ještě vedou odkazy z www.markmade.cz
const SEED = ['/tasky/malfini/handy-900/', '/tasky/malfini/carry-901/', '/tricka/rimeck/base-r06/', '/cepice/malfini/rap-6p-302/'];
const SAFE = /^\/(?:[a-z0-9-]+\/){2,4}$/;
const page = (p) => path.join(OUT, p, 'index.html');

async function live(file) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + '/' + file, { cache: 'no-store' });
      if (r.status === 404) return null;
      if (r.ok) return await r.text();
      throw new Error('HTTP ' + r.status);
    } catch (e) {
      if (i >= 4) throw new Error('Nelze načíst ' + file + ': ' + e.message);
      await new Promise((ok) => setTimeout(ok, 2000 * (i + 1)));
    }
  }
}

function retire(known) {
  const gone = [...new Set(known)].filter((p) => SAFE.test(p) && !fs.existsSync(page(p))).sort();
  const plan = gone.map((p) => {
    let up = p;
    do up = up.replace(/[^/]+\/$/, ''); while (up !== '/' && !fs.existsSync(page(up)));
    return [p, BASE + up];
  });
  for (const [p, url] of plan) {
    fs.mkdirSync(path.join(OUT, p), { recursive: true });
    fs.writeFileSync(page(p), `<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Model už nenabízíme</title><link rel="canonical" href="${url}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${url}"></head><body><h1>Tento model už nenabízíme</h1><p><a href="${url}">Zobrazit podobné modely</a></p></body></html>`, 'utf8');
  }
  fs.writeFileSync(path.join(OUT, 'retired.json'), JSON.stringify(gone), 'utf8');
  return plan;
}

module.exports = { retire };
if (require.main === module) (async () => {
  const sitemap = (await live('sitemap-produkty.xml')) || '';
  const before = JSON.parse((await live('retired.json')) || '[]');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(BASE + '/')).map((u) => u.slice(BASE.length));
  const plan = retire([...SEED, ...before, ...urls]);
  console.log('zrušené modely s přesměrováním:', plan.length, plan.slice(0, 12).map((x) => x.join(' → ')).join(', '));
})().catch((e) => { console.error(e.message); process.exit(1); });

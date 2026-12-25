// Generátor statických produktových stránek pro textil.markmade.cz
// Vstup: raw.json (z scrape.js, data čtená přímo z online katalogu). Výstup: složka OUT.
const fs = require('fs');
const path = require('path');
const { readServerPrices, printTable, applyPrintPrices } = require('./tools/print-prices');

const BASE = (process.env.BASE || 'https://textil.markmade.cz').replace(/\/$/, '');
const MAIN = 'https://www.markmade.cz';
const OUT = process.env.OUT || path.join(__dirname, 'out');
const TODAY = process.env.TODAY || new Date().toISOString().slice(0, 10);

const mk = (name, h1, slug, noun, landing) => ({ name, h1, slug, noun, main: landing ? MAIN + '/' + landing + '/' : null, catalog: MAIN + '/onlinekatalog/?kategorie=' + slug });
// klíč = pole "c" v datech katalogu
const CATS = {
  'Trička': mk('Trička', 'Trička s potiskem', 'tricka', 'trička', 'tricka-s-potiskem'),
  'Mikiny': mk('Mikiny', 'Mikiny s potiskem', 'mikiny', 'mikiny', 'mikiny-s-potiskem'),
  'Polokošile': mk('Polokošile', 'Polokošile s potiskem', 'polokosile', 'polokošile', 'polokosile-s-potiskem'),
  'Čepice': mk('Čepice a kšiltovky', 'Čepice a kšiltovky s potiskem', 'cepice', 'čepice a kšiltovky', 'cepice-s-potiskem'),
  'Bundy-vesty': mk('Bundy a vesty', 'Bundy a vesty s potiskem', 'bundy-vesty', 'bundy a vesty', 'softshellove-bundy-s-potiskem'),
  'Fleece': mk('Fleece', 'Fleecové mikiny a bundy s potiskem', 'fleece', 'fleecové mikiny a bundy', null),
  'Kalhoty-šortky': mk('Kalhoty a šortky', 'Kalhoty a šortky s potiskem', 'kalhoty-sortky', 'kalhoty a šortky', null),
  'Košile': mk('Košile', 'Košile s potiskem', 'kosile', 'košile', null),
  'Froté': mk('Froté', 'Froté zboží s potiskem', 'frote', 'froté zboží', null),
  'Tašky': mk('Tašky', 'Tašky s potiskem', 'tasky', 'tašky', 'tasky-s-potiskem'),
  'Doplňkový sortiment': mk('Doplňky', 'Doplňky s potiskem', 'doplnkovy-sortiment', 'doplňky', null),
  'Ostatní': mk('Ostatní textil', 'Ostatní textil s potiskem', 'ostatni', 'ostatní textil', null),
};
// CANIS (28. 11. 2026): netextilní kategorie katalogu se nepotiskují -> na textil.markmade.cz se negenerují (web je o potisku);
// u CANIS se vynechají i modely bez potisku v textilních kategoriích (ponožky, prádlo, certifikované ochranné oděvy).
const NO_PRINT_CATS = new Set(['Rukavice', 'Obuv', 'Ochranné pomůcky']);
const isCanis = (id) => /^\d{4}-\d{3}$/.test(String(id || ''));
// Zboží, které podle katalogu nepotiskujeme (ručníky, deky, deštníky, Sherpa…; údaj ze serveru, 25. 12. 2026): stránka zůstává, ale potisk neslibuje.
const NO_PRINT_TEXT = 'Tento model standardně nepotiskujeme.';
const NO_PRINT_HELP = 'Napište nám na info@markmade.cz nebo zavolejte na +420 608 505 181 a poradíme vám s alternativou, kterou potisknout jde.';
// přehled slibuje potisk v nadpisu jen tehdy, když jde potisknout aspoň polovina jeho modelů
const mostlyPrint = (items) => items.filter((p) => !p.noPrint).length * 2 >= items.length;
const dropPrint = (s) => s.replace(' s potiskem', '');
const someNoPrint = (items) => items.some((p) => p.noPrint);
const noPrintNote = (items) => (!someNoPrint(items) ? '' : items.every((p) => p.noPrint) ? ' Zboží v tomto přehledu standardně nepotiskujeme, dodáváme ho bez potisku.' : ' Modely, které standardně nepotiskujeme, mají v přehledu poznámku „bez potisku“.');
// odkazy z produktu na související stránky hlavního webu (podle kategorie a použití); ceník a technologie u všech
const MAIN_LINKS = {
  'Trička': [['firemni-tricka-s-logem', 'Firemní trička s logem'], ['merch-na-zakazku', 'Merch na zakázku'], ['tridni-mikiny-a-tricka', 'Třídní trička']],
  'Mikiny': [['potisk-mikiny-na-zada', 'Potisk mikiny na záda'], ['mikina-s-vlastnim-napisem', 'Mikina s vlastním nápisem'], ['maturitni-mikiny', 'Maturitní mikiny']],
  'Polokošile': [['firemni-tricka-s-logem', 'Firemní oblečení s logem']],
  'Čepice': [['merch-na-zakazku', 'Merch na zakázku'], ['merch-na-akce-a-festivaly', 'Merch na akce a festivaly']],
  'Tašky': [['firemni-merch', 'Firemní merch'], ['merch-na-akce-a-festivaly', 'Merch na akce a festivaly']],
};
const TAG_LINKS = { 'u:pra': ['pracovni-odevy-s-potiskem', 'Pracovní oděvy s potiskem'], 'u:spo': ['merch-pro-sportovni-kluby', 'Oblečení pro sportovní kluby'],
  'u:gas': ['zastery-s-potiskem', 'Zástěry s potiskem pro gastro'], 't:zas': ['zastery-s-potiskem', 'Zástěry s potiskem pro gastro'] };
// stránky hlavního webu podle typu trička (4. 11. 2026) a podle značky
const TEE_TAG_LINKS = { 'm:org': ['bio-tricka-s-potiskem', 'Bio trička s potiskem'], 'u:spo': ['sportovni-tricka-s-potiskem', 'Sportovní trička s potiskem'],
  's:dr': ['tricka-s-dlouhym-rukavem-s-potiskem', 'Trička s dlouhým rukávem'], 's:br': ['tilka-s-potiskem', 'Tílka s potiskem'], 'u:det': ['detska-tricka-s-potiskem', 'Dětská trička s potiskem'] };
const BRAND_PAGES = { 'Malfini': 'malfini-s-potiskem', 'Malfini Premium': 'malfini-s-potiskem', "SOL'S": 'sols-s-potiskem', 'James & Nicholson': 'james-nicholson-s-potiskem',
  'B&C': 'b-c-s-potiskem', 'Fruit of the Loom': 'fruit-of-the-loom-s-potiskem', 'Build Your Brand': 'build-your-brand-s-potiskem' };
const isOversize = (p) => /oversize|boxy/i.test(p.name + ' ' + p.sub);
function relatedMain(p) {
  const tags = p.tags || [];
  const l = [];
  if (p.cat === 'Trička') tags.forEach((t) => TEE_TAG_LINKS[t] && l.push(TEE_TAG_LINKS[t]));
  if (/^(Trička|Mikiny)$/.test(p.cat) && isOversize(p)) l.push(['oversize-tricka-a-mikiny-s-potiskem', 'Oversize trička a mikiny']);
  if (p.cat === 'Bundy-vesty' && /softshell/i.test(p.name + ' ' + p.sub)) l.push(['softshellove-bundy-s-potiskem', 'Softshellové bundy s potiskem']);
  if (p.cat === 'Tašky') l.push(['tasky-s-potiskem', 'Tašky a batohy s potiskem']);
  if (BRAND_PAGES[p.brand]) l.push([BRAND_PAGES[p.brand], `${p.brand} s potiskem`]);
  l.push(...(MAIN_LINKS[p.cat] || []), ...tags.map((t) => TAG_LINKS[t]).filter(Boolean));
  if (p.cat === 'Trička') l.push(['jaka-gramaz-tricka', 'Jakou gramáž zvolit'], ['jak-vybrat-velikost-tricka', 'Jak vybrat velikost']);
  l.push(['cena-potisku-tricek', 'Ceník potisku'], ['rozdil-dtg-a-sitotisku', 'DTG, DTF, nebo sítotisk?'], ['co-je-dtf-tisk', 'Co je DTF tisk'], ['jak-prat-potistene-tricko', 'Jak prát potištěné tričko']);
  const seen = new Set();
  return l.filter(([s]) => !seen.has(s) && seen.add(s)).slice(0, 10);
}
function mainLinks(p) {
  return relatedMain(p).map(([s, t]) => `<a href="${MAIN}/${s}/">${esc(t)}</a>`).join(' · ');
}
// ---------- doporučení potisku podle materiálu (DTG jen na 100% bavlnu) ----------
const isCotton100 = (mat) => /100\s*%\s*(?:\p{L}+\s+){0,3}bavln/iu.test(mat || '') && !/polyester|elastan|viskóz|polyamid/i.test(mat || '');
const isSynthetic = (mat) => /polyester|polyamid|elastan|softshell/i.test(mat || '');
function techAdvice(p) {
  const mat = p.spec['Materiál'] || '';
  const avail = (p.x.techs || '').toLowerCase();
  const ok = (t) => !avail || avail.includes(t.toLowerCase());
  const c100 = isCotton100(mat);
  const parts = [];
  if (ok('sítotisk')) parts.push('sítotisk pro logo nebo jednodušší motiv ve větším počtu kusů');
  if (ok('DTF')) parts.push(`DTF pro barevné motivy a detaily už od 10 kusů${isSynthetic(mat) ? ' – pružný potisk drží i na syntetických vláknech' : ''}`);
  if (ok('DTG') && c100) parts.push('DTG pro fotky a jemné detaily s měkkým omakem');
  if (!parts.length) return '';
  const lead = c100 ? `${p.full} je ze 100% bavlny, takže se hodí pro všechny naše technologie` : mat ? `${p.full} je z materiálu ${lcFirst(mat.replace(/\s+/g, ' '))}${isSynthetic(mat) ? ', DTG proto nedoporučujeme (je určené jen pro 100% bavlnu)' : ''}` : `Pro ${p.full} doporučujeme`;
  return `${lead}: ${parts.join(', ')}.`;
}
const USE = { 'u:fir': 'firemní a reprezentativní oblečení', 'u:pro': 'akce a reklamní kampaně', 'u:spo': 'sport a pohyb', 'u:out': 'ven a do nepohody', 'u:pra': 'pracovní provoz', 'u:det': 'děti, školy a kroužky' };
function useSentence(p) {
  const u = (p.tags || []).map((t) => USE[t]).filter(Boolean);
  if (!u.length) return '';
  return `V katalogu je model zařazený pro ${u.length > 1 ? u.slice(0, -1).join(', ') + ' a ' + u[u.length - 1] : u[0]}${(p.tags || []).includes('m:org') ? ' a je z organické bavlny' : ''}.`;
}
// podobné modely: stejná kategorie, co nejvíc společných vlastností (štítky), blízká gramáž; nejvýš 3 stejné značky
function similar(p, all) {
  const g = gramNum(p), tags = new Set(p.tags || []);
  const sc = (x) => (x.tags || []).filter((t) => tags.has(t)).length * 100 - Math.abs(gramNum(x) - g) + (x.brand === p.brand ? 5 : 0);
  const cand = all.filter((x) => x.id !== p.id && x.cat === p.cat && !x.weak).sort((a, b) => sc(b) - sc(a));
  const out = [], per = {};
  for (const x of cand) { if ((per[x.brand] || 0) >= 3) continue; per[x.brand] = (per[x.brand] || 0) + 1; out.push(x); if (out.length >= 6) break; }
  return out;
}
// tematické přehledy (jen odkazují na produkty, žádný duplicitní obsah)
const HUBS = [
  { tag: 'u:pra', slug: 'pracovni-odevy', name: 'Pracovní oděvy', h1: 'Pracovní oděvy s potiskem a logem', main: MAIN + '/pracovni-odevy-s-potiskem/', catalog: MAIN + '/onlinekatalog/?pouziti=pracovni', intro: 'Pracovní trička, mikiny, bundy, kalhoty a vesty, které vydrží praní i provoz. Vyberte model a zjistěte cenu textilu i potisku loga od 10 kusů.' },
  { tag: 'u:spo', slug: 'sportovni-textil', name: 'Sportovní textil', h1: 'Sportovní a funkční textil s potiskem', main: MAIN + '/sportovni-tricka-s-potiskem/', catalog: MAIN + '/onlinekatalog/?pouziti=sport-a-funkcni', intro: 'Sportovní trička, funkční mikiny a týmové oblečení pro kluby, závody a akce. Potisk od 10 kusů z vlastní dílny.' },
  { tag: 'u:det', slug: 'detsky-textil', name: 'Dětský textil', h1: 'Dětské oblečení s potiskem', main: MAIN + '/detska-tricka-s-potiskem/', catalog: MAIN + '/onlinekatalog/?pohlavi=detske', intro: 'Dětská trička, mikiny a čepice pro školy, školky, kroužky a rodiny. Potisk od 10 kusů, ceny hned u každého modelu.' },
];
const PER_PAGE = 48;
const USED_TITLES = new Set();
const DUP_NAMES = new Set();   // názvy Product, které má víc modelů (Malfini Classic 101 a 1E1…) → doplní se kód
// kategorie, kde je gramáž smysluplný údaj pro výběr (u bund se uvádí gramáž svrchní látky, což klame)
const GRAM_CATS = new Set(['Trička', 'Mikiny', 'Polokošile', 'Košile', 'Froté', 'Fleece']);

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const kc = (n) => new Intl.NumberFormat('cs-CZ').format(Math.round(n)).replace(/ /g, ' ') + ' Kč';
const lcFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const trunc = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

// ---------- parsování ----------
function parse(r) {
  const t = r.text.replace(/[   ]/g, ' ');
  r.ddesc = r.ddesc.replace(/[   ]/g, ' ');
  const tiers = [];
  const num = (s) => parseInt(String(s).replace(/\s/g, ''), 10);
  for (const m of t.matchAll(/^(\d+)(?:–(\d+)|\+) ks\t(od )?(\d[\d ]*) Kč\t(?:od )?(\d[\d ]*) Kč$/gm)) {
    tiers.push({ from: +m[1], to: m[2] ? +m[2] : null, net: num(m[4]), gross: num(m[5]), from_: !!m[3] });
  }
  // ceník potisku
  const print = { cols: [], rows: [] };
  const pi = t.indexOf('Počet kusů');
  if (pi >= 0) {
    const seg = t.slice(pi, t.indexOf('Firmám', pi) > 0 ? t.indexOf('Firmám', pi) : pi + 1500);
    const hdr = seg.split('\n')[0].split('\t').slice(1).map((s) => s.trim()).filter(Boolean);
    print.cols = hdr;
    for (const m of seg.matchAll(/(\d+–\d+) ks\s*\t\s*\n?([\s\S]*?)(?=\n\d+–\d+ ks|\n\d+\+ ks|$)/g)) {
      const nums = [...m[2].matchAll(/(\d[\d ]*) Kč(?! s DPH)/g)].map((x) => num(x[1]));
      if (nums.length >= hdr.length) print.rows.push({ range: m[1], vals: nums.slice(0, hdr.length) });
    }
  }
  const placements = [];
  const seenP = new Set();
  for (const m of t.matchAll(/^([^\n(]+?) \(([^)\n]+)\)\n(\d[\d ]*) Kč bez DPH · (\d[\d ]*) Kč s DPH \/ ks/gm)) {
    const k = m[1] + m[2];
    if (!seenP.has(k)) { seenP.add(k); placements.push({ name: m[1].trim(), size: m[2], net: num(m[3]) }); }
  }
  const sizes = (r.ddesc.match(/velikosti ([^.]+)\./) || [])[1] || '';
  const techs = (r.ddesc.match(/Vhodné pro potisk: ([^.]+)\./) || [])[1] || '';
  const stock = (t.match(/Skladem u dodavatele(?: \(([\d\s]+) ks\))?/) || [])[0] || '';
  return { tiers, print, placements, sizes, techs, stock };
}

const gramNum = (r) => parseInt((r.spec['Gramáž'] || '').match(/\d+/) || [0], 10);

// Výprodejové modely Malfini, které katalog zařadil do doplňků, i když typ říká druh oděvu („Softshellová bunda dámská“, 5Y1).
// Zdroj je opravený v katalog-malfini/build_katalog.py (category_of); tady pojistka, dokud se katalog nepřegeneruje (6. 11. 2026).
const SUB_CAT = [['tričk', 'Trička'], ['polokošil', 'Polokošile'], ['mikin', 'Mikiny'], ['fleece', 'Fleece'], ['bund', 'Bundy-vesty'], ['vest', 'Bundy-vesty'],
  ['kalhot', 'Kalhoty-šortky'], ['šortk', 'Kalhoty-šortky'], ['košil', 'Košile'], ['čepic', 'Čepice'], ['froté', 'Froté'], ['tašk', 'Tašky']];
function fixCat(p) {
  if (p.cat !== 'Doplňkový sortiment' || !/^Malfini/.test(p.brand || '')) return null;
  const sub = (p.sub || '').toLowerCase();
  const hit = SUB_CAT.find(([k]) => new RegExp('(^|\\s)' + k, 'u').test(sub));
  return hit ? hit[1] : null;
}
const MOVED = [];   // [stará cesta, nová URL] → na staré adrese přesměrování

function slugs(p) {
  if (!CATS[p.cat]) throw new Error('neznámá kategorie ' + p.cat + ' u ' + p.id);
  p.catSlug = CATS[p.cat].slug;
  p.brandSlug = slugify(p.brand);
  p.slug = slugify(p.name + ' ' + p.id);
  p.path = `/${p.catSlug}/${p.brandSlug}/${p.slug}/`;
  p.url = BASE + p.path;
  p.full = `${p.brand} ${p.name}`;
  p.type = lcFirst(p.sub || CATS[p.cat].noun);
  p.catalogUrl = `${MAIN}/onlinekatalog/#produkt-${p.id}`;
}

// ---------- texty ----------
function intro(p) {
  const g = gramNum(p);
  const cat = p.cat;
  const mat = (p.spec['Materiál'] || '').replace(/\s*%/g, ' %').replace(/\s+/g, ' ');
  const weight = g ? (g < 140 ? 'lehčím materiálům' : g < 175 ? 'středně silným materiálům' : g < 230 ? 'silnějším materiálům' : 'těžkým materiálům') : '';
  const bits = [];
  bits.push(`${cap(p.type)} ${p.full} (kód ${p.id}) ${mat ? 'z materiálu ' + lcFirst(mat) : p.noPrint ? '' : 'je vhodný textil k potisku'}${g ? ` s gramáží ${g} g/m²` : ''}${p.colors.length ? `, k dispozici ${vePred(p.colors.length)} ${p.colors.length} ${plural(p.colors.length, 'barvě', 'barvách', 'barvách')}` : ''}${p.x.sizes ? ` a velikostech ${p.x.sizes}` : ''}.`.replace(/ +(?=[ ,.])/g, ''));
  const useMap = {
    'Trička': g < 160 ? 'Hodí se na akce, do kanceláře i jako týmové nebo reklamní tričko.' : 'Odolá častému praní, takže se hodí i na pracovní a každodenní nošení.',
    'Mikiny': 'Hodí se jako týmová, firemní nebo školní mikina na chladnější měsíce.',
    'Polokošile': 'Hodí se jako reprezentativní firemní oblečení pro obchod, služby i zákaznický servis.',
    'Bundy-vesty': 'Hodí se jako firemní, týmová nebo pracovní vrstva na ven.',
    'Fleece': 'Hodí se jako teplá firemní nebo týmová vrstva na chladnější dny.',
    'Kalhoty-šortky': 'Hodí se jako součást pracovního nebo firemního oblečení.',
    'Košile': 'Hodí se jako reprezentativní firemní oblečení.',
  };
  if (cat === 'Čepice') {
    bits.push('Hodí se na týmový merch, akce, firemní kolekce i dárkové balíčky.');
  } else if (weight && GRAM_CATS.has(cat)) {
    bits.push(`Gramáž ${g} g/m² řadíme ${/^st/.test(weight) ? 'ke' : 'k'} ${weight}. ${useMap[cat] || ''}`.trim());
  } else if (useMap[cat]) {
    bits.push(useMap[cat]);
  }
  if ((p.tags || []).includes('u:pra')) bits.push('Model je určený do provozu, kde se oblečení často nosí a pere.');
  if (p.noPrint) bits.push(`${NO_PRINT_TEXT} Dodáme ho bez potisku, samostatně nebo společně s potištěným textilem.`);
  else if (p.x.techs) bits.push(`Potisk provádíme ve vlastní dílně technologií: ${p.x.techs.replace(/, /g, ', ')}. Pomůžeme vybrat tu nejvhodnější pro váš motiv a počet kusů.`);
  return bits;
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// „ve 2, ve 3, ve 4, ve 12–14, ve 20–49, ve 200–499 barvách“, jinak „v“ (6. 11. 2026)
const vePred = (n) => (/^[234]/.test(String(n)) || (n >= 12 && n <= 14) ? 've' : 'v');
const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

function printCols(p) { return p.x.print; }

function exampleRows(p) {
  // Orientační cena hotového kusu: textil + potisk A (10×10) a případně B (A4)
  const pr = p.x.print;
  if (!pr.rows.length) return [];
  const small = 0;
  const a4 = pr.cols.findIndex((c) => /A4/.test(c));
  const useBack = p.cat !== 'Čepice' && a4 >= 0;
  const rows = [];
  const qs = [5, 10, 25, 50];
  for (const q of qs) {
    const tier = p.x.tiers.find((t) => q >= t.from && (t.to == null || q <= t.to));
    const prow = pr.rows.find((r) => { const [a, b] = r.range.split('–').map(Number); return q >= a && q <= b; });
    if (!tier || !prow) continue;
    const per = tier.net + prow.vals[small] + (useBack ? prow.vals[a4] : 0);
    rows.push({ q, textil: tier.net, p1: prow.vals[small], p2: useBack ? prow.vals[a4] : null, per, total: per * q });
  }
  return rows;
}

// ---------- šablony ----------
const CSS = `
:root{--bg:#fff;--fg:#1a1a1a;--mut:#666;--line:#e3e3e3;--acc:#111;--soft:#f6f6f4;--cta:#b4231a}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--fg);background:var(--bg)}
a{color:inherit}a:hover{color:var(--cta)}
.wrap{max-width:1100px;margin:0 auto;padding:0 16px}
header.site{border-bottom:1px solid var(--line)}header.site .wrap{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding-top:12px;padding-bottom:12px}
.logo{font-weight:800;font-size:20px;text-decoration:none;letter-spacing:.3px}
nav.top{display:flex;gap:16px;flex-wrap:wrap;font-size:15px}nav.top a{text-decoration:none;color:var(--mut)}
.bc{font-size:14px;color:var(--mut);margin:14px 0}.bc a{color:var(--mut)}
h1{font-size:clamp(24px,4vw,34px);line-height:1.2;margin:8px 0 14px}h2{font-size:22px;margin:32px 0 10px}h3{font-size:17px;margin:20px 0 6px}
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px;align-items:start}
@media(max-width:800px){.grid2{grid-template-columns:1fr}}
.pic{background:var(--soft);border-radius:8px;aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;overflow:hidden}.pic img{width:100%;height:100%;object-fit:contain}
.th{display:flex;gap:8px;margin-top:8px}.th img{width:72px;height:72px;object-fit:contain;background:var(--soft);border-radius:6px}
.badge{display:inline-block;background:var(--soft);border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:13px;margin:0 6px 6px 0}
.price{font-size:28px;font-weight:800}.price small{font-size:14px;font-weight:400;color:var(--mut)}
.btn{display:inline-block;background:var(--cta);color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:700;margin:6px 8px 6px 0}.btn:hover{color:#fff;opacity:.9}
.btn.alt{background:#fff;color:var(--fg);border:1px solid var(--fg)}.btn.alt:hover{color:var(--fg)}
table{border-collapse:collapse;width:100%;font-size:15px;margin:8px 0 4px}th,td{border:1px solid var(--line);padding:7px 10px;text-align:right}th:first-child,td:first-child{text-align:left}thead th{background:var(--soft)}
.sw{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:8px 0}.sw li{display:flex;align-items:center;gap:6px;font-size:14px;border:1px solid var(--line);border-radius:999px;padding:3px 10px 3px 4px}.sw i{width:18px;height:18px;border-radius:50%;border:1px solid #bbb;display:inline-block}
dl.spec{display:grid;grid-template-columns:150px 1fr;gap:4px 14px;margin:8px 0}dl.spec dt{color:var(--mut)}dl.spec dd{margin:0}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px;list-style:none;padding:0;margin:14px 0}
.card{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff}.card a{display:block;text-decoration:none}.card .pic{border-radius:0}.card .t{padding:10px 12px 12px;font-size:15px}.card b{display:block}.card span{color:var(--mut);font-size:14px}
footer.site{margin-top:48px;border-top:1px solid var(--line);background:var(--soft);padding:24px 0;font-size:14px;color:var(--mut)}footer.site a{color:var(--mut)}
.note{font-size:13px;color:var(--mut)}
details{border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin:8px 0}summary{cursor:pointer;font-weight:600}
`;

function layout({ title, desc, canonical, body, ld, ogImage, ogType, robots }) {
  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="${robots || 'index,follow,max-image-preview:large'}">
<meta property="og:locale" content="cs_CZ">
<meta property="og:type" content="${ogType || 'website'}">
<meta property="og:site_name" content="Markmade">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
${ogImage ? `<meta property="og:image" content="${ogImage}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="https://1f508b567d.clvaw-cdnwnd.com/a42d0468d92fb184fba4b0c1a5aef5bd/200000188-4fac74fac9/mm512.png?ph=1f508b567d">
<link rel="stylesheet" href="/style.css">
${(ld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
</head>
<body>
<header class="site"><div class="wrap">
<a class="logo" href="${MAIN}/">Markmade</a>
<nav class="top" aria-label="Hlavní menu">
<a href="${BASE}/">Katalog textilu</a>
<a href="${MAIN}/onlinekatalog/">Online katalog s cenami</a>
<a href="${MAIN}/technologie-potisku/">Technologie potisku</a>
<a href="${MAIN}/nase-prace/">Naše práce</a>
<a href="${MAIN}/faq/">Časté dotazy</a>
<a href="${MAIN}/kontakt/">Kontakt</a>
</nav></div></header>
<main class="wrap">
${body}
</main>
<footer class="site"><div class="wrap">
<p><b>Mark made agency s.r.o.</b> · IČO 23564695 · potisk textilu z vlastní tiskové výroby od 10 kusů · <a href="tel:+420608505181">+420 608 505 181</a> · <a href="mailto:info@markmade.cz">info@markmade.cz</a></p>
<p><a href="${MAIN}/">Hlavní web</a> · <a href="${MAIN}/onlinekatalog/">Online katalog</a> · <a href="${MAIN}/kontakt/">Poptávka</a> · <a href="${MAIN}/gdpr/">Ochrana osobních údajů</a></p>
</div></footer>
</body></html>`;
}

function breadcrumbs(items) {
  const html = `<nav class="bc" aria-label="Drobečková navigace">${items.map((it, i) => (i < items.length - 1 ? `<a href="${it.url}">${esc(it.name)}</a>` : `<span>${esc(it.name)}</span>`)).join(' › ')}</nav>`;
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })) };
  return { html, ld };
}

const card = (p) => {
  const t5 = p.x.tiers[0];
  return `<li class="card"><a href="${p.path}"><div class="pic"><img src="${p.thumbs[0] || p.img}" alt="${esc(p.full + ' – ' + p.type)}" width="400" height="400" loading="lazy"></div><div class="t"><b>${esc(p.name)}</b><span>${esc(p.brand)} · ${esc(p.sub)}</span><br><span>${t5 ? (p.noPrint ? 'bez potisku, od ' : 'textil od ') + kc(t5.net) : ''}</span></div></a></li>`;
};

function productPage(p, all) {
  const t = p.x.tiers;
  const t5 = t[0];
  const tMinGross = t.reduce((m, x) => Math.min(m, x.gross), Infinity);
  const printMin = p.x.print.rows.length ? Math.min(...p.x.print.rows.map((r) => r.vals[0])) : null;
  // stejný název u víc modelů (Classic 101 / 1E1) → kód modelu hned za názvem, délka se hlídá i s kódem (6. 11. 2026)
  const nm = DUP_NAMES.has(p.full + ' – ' + p.type) ? `${p.full} ${p.id}` : p.full;
  let title = (p.noPrint ? [`${cap(p.type)} ${nm} | Markmade`] : [
    `${cap(p.type)} ${nm} s potiskem od 10 ks | Markmade`,
    `${cap(p.type)} ${nm} s potiskem | Markmade`,
    `${cap(p.type)} ${nm} | Markmade`,
    `${nm} s potiskem od 10 ks | Markmade`,
    `${nm} s potiskem | Markmade`,
  ]).find((x) => x.length <= 62) || `${nm} | Markmade`;
  if (USED_TITLES.has(title)) title = title.replace(' | Markmade', ` ${p.id} | Markmade`);
  USED_TITLES.add(title);
  const g = gramNum(p);
  const descParts = [`${cap(p.type)} ${p.full}`, [g && GRAM_CATS.has(p.cat) ? g + ' g/m²' : '', (p.spec['Materiál'] || '')].filter(Boolean).join(', '), p.colors.length + ' ' + plural(p.colors.length, 'barva', 'barvy', 'barev'), t5 ? `textil od ${kc(t5.net)} bez DPH` : '', p.noPrint ? 'dodáváme bez potisku' : printMin ? `potisk od ${kc(printMin)}` : '', p.noPrint ? 'od 10 ks celkem' : 'od 10 ks, vlastní dílna'];
  const desc = trunc(descParts.filter(Boolean).join(' · ') + '.', 158);
  const c = CATS[p.cat];
  const bc = breadcrumbs([
    { name: 'Katalog textilu', url: BASE + '/' },
    { name: c.name, url: `${BASE}/${p.catSlug}/` },
    { name: p.brand, url: `${BASE}/${p.catSlug}/${p.brandSlug}/` },
    { name: p.full, url: p.url },
  ]);
  const ex = p.noPrint ? [] : exampleRows(p);
  const exHasBack = ex.length && ex[0].p2 != null;
  const a4i = p.x.print.cols.findIndex((c2) => /A4/.test(c2));
  const related = similar(p, all);
  const imgs = [p.img, ...p.thumbs.slice(1).map((u) => u.replace('~w400', '~w800'))].filter(Boolean);
  const advice = p.noPrint ? '' : techAdvice(p);
  const use = useSentence(p);
  const exAt = (q) => ex.find((r) => r.q === q);
  const priceFaq = exAt(10) && exAt(50) ? `Při 10 kusech vychází kus s potiskem na ${kc(exAt(10).per)}, při 50 kusech na ${kc(exAt(50).per)} bez DPH (textil v nejlevnější barvě, potisk ${p.x.print.cols[0] || 'loga'}${exHasBack ? ` a ${p.x.print.cols[a4i]} na zádech` : ''}). Přesnou cenu podle barvy a velikostí ukáže online katalog.` : '';
  const faqs = [
    p.noPrint ? [`Od kolika kusů ${p.full} dodáte?`, 'Od 10 kusů celkem a zároveň od 1 500 Kč bez DPH za celou objednávku. Modely, barvy i velikosti můžete libovolně kombinovat, od jednoho modelu stačí 1 kus.']
      : [`Od kolika kusů ${p.full} s potiskem vyrobíte?`, 'Od 10 kusů celkem a zároveň od 1 500 Kč bez DPH za textil s potiskem. Modely, barvy i velikosti můžete libovolně kombinovat, od jednoho modelu stačí 1 kus.'],
    p.noPrint ? [`Potisknete ${p.full}?`, `${NO_PRINT_TEXT} ${NO_PRINT_HELP}`]
      : [`Jaký potisk je na ${p.full} nejlepší?`, `${advice || (p.x.techs ? `Tento model je vhodný pro: ${p.x.techs}.` : '')} Nejvhodnější technologii doporučíme podle motivu a počtu kusů.`.trim()],
    priceFaq ? [`Kolik stojí ${p.full} s potiskem?`, priceFaq] : null,
    p.x.sizes ? [`V jakých velikostech je ${p.full}?`, `Ve velikostech ${p.x.sizes}. Do nejmenší objednávky 10 kusů se počítá všechen textil dohromady.`] : null,
    ['Jsou ceny konečné?', 'Ceny jsou orientační. ' + (p.noPrint ? 'Přesnou cenu a termín' : 'Přesnou cenu včetně potisku a termínu') + ' potvrdíme v nezávazné nabídce, obvykle do 24 hodin.'],
  ].filter(Boolean);

  const ld = [
    bc.ld,
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: `${p.full} – ${p.type}${DUP_NAMES.has(p.full + ' – ' + p.type) ? ` (kód ${p.id})` : ''}`,
      sku: p.id,
      mpn: p.id,
      brand: { '@type': 'Brand', name: p.brand },
      category: c.name,
      image: imgs,
      // dodavatel popis většinou nedává → stejný text jako úvod stránky (Google bere popis produktu jako doporučené pole)
      description: trunc(p.ddesc.replace(/\s+/g, ' ').trim() || [...intro(p), use].filter(Boolean).join(' '), 500),
      url: p.url,
      ...(p.spec['Materiál'] ? { material: p.spec['Materiál'] } : {}),
      ...(p.colors.length ? { color: p.colors.slice(0, 30).map((x) => x.name).join(', ') } : {}),
      additionalProperty: [
        g && GRAM_CATS.has(p.cat) ? { '@type': 'PropertyValue', name: 'Gramáž', value: g + ' g/m²' } : null,
        p.spec['Materiál'] ? { '@type': 'PropertyValue', name: 'Materiál', value: p.spec['Materiál'] } : null,
        p.x.sizes ? { '@type': 'PropertyValue', name: 'Velikosti', value: p.x.sizes } : null,
        p.x.techs ? { '@type': 'PropertyValue', name: 'Vhodné pro potisk', value: p.x.techs } : null,
      ].filter(Boolean),
      offers: t5 ? {
        // ceny s DPH (zákazník je v Googlu porovnává s DPH); obě hodnoty jsou vidět v tabulce „Cena textilu podle množství“
        '@type': 'AggregateOffer', priceCurrency: 'CZK', lowPrice: tMinGross, highPrice: t5.gross, offerCount: t.length,
        priceSpecification: { '@type': 'PriceSpecification', priceCurrency: 'CZK', minPrice: tMinGross, maxPrice: t5.gross, valueAddedTaxIncluded: true },
        itemCondition: 'https://schema.org/NewCondition', availability: 'https://schema.org/InStock', url: p.url,
        seller: { '@type': 'Organization', name: 'Markmade', legalName: 'Mark made agency s.r.o.', url: MAIN + '/' },
      } : undefined,
    },
  ];

  const tiersTable = t.length ? `<table><thead><tr><th>Množství (stejný model)</th><th>Cena za kus bez DPH</th><th>Cena za kus s DPH</th></tr></thead><tbody>${t.map((x) => `<tr><td>${x.from}${x.to ? '–' + x.to : '+'} ks</td><td>${x.from_ ? 'od ' : ''}${kc(x.net)}</td><td>${x.from_ ? 'od ' : ''}${kc(x.gross)}</td></tr>`).join('')}<tr><td>100+ ks</td><td colspan="2">individuální nabídka</td></tr></tbody></table>` : '';
  const printTable = p.x.print.rows.length ? `<table><thead><tr><th>Počet stejných potisků</th>${p.x.print.cols.map((c2) => `<th>${esc(c2)}</th>`).join('')}</tr></thead><tbody>${(p.x.print.small ? [p.x.print.small] : []).concat(p.x.print.rows).map((r) => `<tr><td>${r.range} ks</td>${r.vals.map((v) => `<td>${kc(v)}</td>`).join('')}</tr>`).join('')}<tr><td>100+ ks</td><td colspan="${p.x.print.cols.length}">individuální nabídka</td></tr></tbody></table>` : '';
  const exTable = ex.length ? `<table><thead><tr><th>Počet kusů</th><th>Textil</th><th>Potisk ${esc(p.x.print.cols[0] || '')}</th>${exHasBack ? `<th>Potisk ${esc(p.x.print.cols[a4i])}</th>` : ''}<th>Cena kusu</th><th>Celkem bez DPH</th></tr></thead><tbody>${ex.map((r) => `<tr><td>${r.q} ks</td><td>${kc(r.textil)}</td><td>${kc(r.p1)}</td>${exHasBack ? `<td>${kc(r.p2)}</td>` : ''}<td><b>${kc(r.per)}</b></td><td>${kc(r.total)}</td></tr>`).join('')}</tbody></table>` : '';
  const placeList = p.x.placements.length ? `<ul>${p.x.placements.map((x) => `<li>${esc(x.name)} (${esc(x.size)})${x.net == null ? '' : ` – od ${kc(x.net)} bez DPH za kus`}</li>`).join('')}</ul>` : '';
  const specs = Object.entries(p.spec).filter(([k]) => k !== 'Kód modelu').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') + `<dt>Kód modelu</dt><dd>${esc(p.id)}</dd>` + (p.x.sizes ? `<dt>Velikosti</dt><dd>${esc(p.x.sizes)}</dd>` : '') + (p.x.techs ? `<dt>Vhodné pro potisk</dt><dd>${esc(p.x.techs)}</dd>` : '');
  const sw = p.colors.map((x) => `<li><i style="background:${esc(x.bg)}"></i>${esc(x.name)}</li>`).join('');

  const body = `${bc.html}
<div class="grid2">
<div>
<div class="pic"><img src="${esc(p.img)}" alt="${esc(p.full + ' – ' + p.type + ', ' + (p.colors[0] ? p.colors[0].name : ''))}" width="800" height="800" fetchpriority="high"></div>
<div class="th">${p.thumbs.slice(0, 5).map((u, i) => `<img src="${esc(u)}" alt="${esc(p.full)} – fotka ${i + 1}" width="72" height="72" loading="lazy">`).join('')}</div>
</div>
<div>
<h1>${esc(cap(p.type))} ${esc(p.full)}${p.noPrint ? '' : ' s potiskem od 10 kusů'}</h1>
<p><span class="badge">${esc(p.brand)}</span><span class="badge">kód ${esc(p.id)}</span>${g && GRAM_CATS.has(p.cat) ? `<span class="badge">${g} g/m²</span>` : ''}<span class="badge">${p.colors.length} ${plural(p.colors.length, 'barva', 'barvy', 'barev')}</span>${p.noPrint ? '<span class="badge">bez potisku</span>' : ''}</p>
${t5 ? `<p class="price">od ${kc(t5.net)} <small>za kus textilu bez DPH při odběru ${t5.from}–${t5.to} ks</small></p>` : ''}
${intro(p).map((s) => `<p>${esc(s)}</p>`).join('\n')}
${use ? `<p>${esc(use)}</p>` : ''}
<p><a class="btn" href="${p.catalogUrl}">Vybrat barvy a poptat v katalogu</a><a class="btn alt" href="${MAIN}/kontakt/">Nezávazná poptávka</a></p>
<p class="note">Cena textilu je uvedena od nejlevnější barvy a platí za kus bez DPH a bez potisku. Přesnou cenu podle barvy a velikostí vidíte v online katalogu. Zakázky realizujeme od 10 kusů celkem (nejméně 1 500 Kč bez DPH), modely, barvy i velikosti lze libovolně kombinovat.</p>
</div>
</div>

<h2>Parametry produktu</h2>
<dl class="spec">${specs}</dl>
${p.specp ? `<p>${esc(p.specp)}</p>` : ''}

<h2>Dostupné barvy</h2>
<ul class="sw">${sw}</ul>
${advice ? `
<h2>Jaký potisk zvolit</h2>
<p>${esc(advice)} Nevíte si rady? Porovnejte <a href="${MAIN}/rozdil-dtg-a-sitotisku/">DTG, DTF a sítotisk</a> nebo nám napište.</p>` : ''}

<h2>Cena textilu podle množství</h2>
${tiersTable}
<p class="note">Množstevní cena textilu se počítá podle počtu kusů stejného modelu. Ceny jsou orientační; přesnou cenu potvrdíme v nabídce.</p>

${exTable ? `<h2>Orientační cena hotového kusu s potiskem</h2>
<p>Příklad: ${esc(p.full)} s jedním potiskem ${esc(p.x.print.cols[0] || '')}${exHasBack ? ` a jedním potiskem ${esc(p.x.print.cols[a4i])} na zádech` : ''}. Ceny za kus bez DPH, potisk se počítá podle počtu stejných aplikací.</p>
${exTable}` : ''}

${p.noPrint ? `<h2>Potisk</h2>
<p>${NO_PRINT_TEXT} ${NO_PRINT_HELP}</p>` : `${(placeList || printTable) ? `<h2>Ceník potisku</h2>
${placeList ? `<h3>Možná umístění</h3>${placeList}` : ''}
${printTable}` : `<h2>Potisk</h2>
<p>Cenu potisku pro tento model potvrdíme v nezávazné nabídce. Potisk provádíme ve vlastní dílně od 10 kusů.</p>`}
<p class="note">Drobná grafická podpora je v ceně. Ceník platí stejně pro firmy i jednotlivce, od 100 kusů potisk naceníme na míru.</p>`}

<h2>Časté dotazy k ${esc(p.full)}</h2>
${faqs.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('\n')}

${related.length ? `<h2>Podobné modely</h2><ul class="cards">${related.map(card).join('')}</ul>` : ''}
<p><a href="/${p.catSlug}/">Všechny modely: ${esc(c.noun)}</a> · <a href="/${p.catSlug}/${p.brandSlug}/">${esc(c.name)} ${esc(p.brand)}</a>${c.main && !p.noPrint ? ` · <a href="${c.main}">Více o potisku: ${esc(c.noun)}</a>` : ''} · <a href="${c.catalog}">Celá kategorie v online katalogu</a></p>
${p.noPrint ? `<h2>Hledáte textil k potisku?</h2>
<p><a href="/tricka/">Trička</a> · <a href="/mikiny/">Mikiny</a> · <a href="/polokosile/">Polokošile</a> · <a href="/tasky/">Tašky</a> · <a href="/cepice/">Čepice a kšiltovky</a></p>` : `<h2>Inspirace a rady</h2>
<p>${mainLinks(p)}</p>`}`;

  // FAQ ld – stejné otázky jako na stránce
  ld.push({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faqs.map(([qq, a]) => ({ '@type': 'Question', name: qq, acceptedAnswer: { '@type': 'Answer', text: a } })),
  });
  return layout({ title, desc, canonical: p.url, body, ld, ogImage: p.img, ogType: 'website', robots: p.weak ? 'noindex,follow' : '' });
}

function listPage({ title, desc, canonical, h1, introHtml, crumbs, items, extraHtml, pagerHtml, offset }) {
  const bc = breadcrumbs(crumbs);
  const ld = [bc.ld, { '@context': 'https://schema.org', '@type': 'ItemList', name: h1, itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: (offset || 0) + i + 1, url: p.url, name: p.full + ' – ' + p.type })) }];
  const body = `${bc.html}<h1>${esc(h1)}</h1>${introHtml}${extraHtml || ''}<ul class="cards">${items.map(card).join('')}</ul>${pagerHtml || ''}`;
  return layout({ title, desc, canonical, body, ld, ogImage: items[0] && items[0].img });
}

// zapíše stránkovaný výpis (base např. "/tricka/"), vrací URL pro sitemapu
function writeList(base, cfg, pri) {
  const chunks = [];
  for (let i = 0; i < Math.max(1, Math.ceil(cfg.items.length / PER_PAGE)); i++) chunks.push(cfg.items.slice(i * PER_PAGE, (i + 1) * PER_PAGE));
  const out = [];
  chunks.forEach((chunk, i) => {
    const pth = i ? `${base}strana-${i + 1}/` : base;
    const pager = chunks.length > 1 ? `<nav class="bc" aria-label="Stránkování" style="margin-top:20px">${chunks.map((_, j) => (j === i ? `<b>${j + 1}</b>` : `<a href="${j ? `${base}strana-${j + 1}/` : base}">${j + 1}</a>`)).join(' · ')}</nav>` : '';
    const suffix = i ? ` – strana ${i + 1}` : '';
    const crumbs = cfg.crumbs.slice();
    if (i) crumbs.push({ name: `Strana ${i + 1}`, url: BASE + pth });
    write(pth.slice(1) + 'index.html', listPage({
      title: (() => { let t = cfg.title.replace(' | Markmade', suffix + ' | Markmade'); if (t.length > 66) t = t.replace(' od 10 kusů', '').replace(' od 10 ks', ''); return t.length > 66 ? t.replace(' s potiskem', '') : t; })(), desc: i ? trunc(cfg.desc + suffix, 158) : cfg.desc,
      canonical: BASE + pth, h1: cfg.h1 + suffix, introHtml: i ? '' : cfg.introHtml, extraHtml: i ? '' : cfg.extraHtml,
      crumbs, items: chunk, pagerHtml: pager, offset: i * PER_PAGE,
    }));
    out.push({ loc: BASE + pth, pri: i ? '0.4' : pri });
  });
  return out;
}

// ---------- build ----------
function write(rel, content) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content, 'utf8');
}

(function main() {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'raw.json'), 'utf8'));
  // Ceny textilu ze serveru (tools/server-prices.js): „od“ = nejlevnější objednatelná varianta, ne výchozí barva detailu.
  const sp = readServerPrices();
  if (!sp && process.env.REQUIRE_SERVER_PRICES) throw new Error('Chybí server-prices.json');
  const serverPrint = sp ? printTable(sp.print) : null;
  let spUsed = 0;
  const built = raw.filter((r) => !NO_PRINT_CATS.has(r.cat)).map((r) => {
    const p = { ...r }; p.x = parse(r); slugs(p);
    if (serverPrint) applyPrintPrices(p.x, serverPrint);
    const fc = fixCat(p);
    if (fc) { const old = p.path; p.cat = fc; slugs(p); MOVED.push([old, p.url]); }
    // jen když server model zná a řekne, že se nepotiskuje; neznámý údaj web nemění
    p.noPrint = !!(sp && sp.methods && sp.methods[p.id] === '');
    const pk = sp && sp.models[p.id];
    if (pk && p.x.tiers.length) {
      for (const t of p.x.tiers) {
        const k = sp.tiers.indexOf(t.from);
        if (k >= 0 && pk[k] > 0) { t.net = pk[k]; t.gross = Math.ceil(pk[k] * 1.21 - 1e-9); }
      }
      spUsed++;
    }
    return p;
  }).filter((p) => p.x.tiers.length && !(isCanis(p.id) && !p.x.techs));
  console.log(`bez potisku podle katalogu: ${built.filter((p) => p.noPrint).length} modelů`);
  if (sp) console.log(`ceny ze serveru (revize ${String(sp.revision).slice(0, 12)}): ${spUsed} modelů`);
  // slabé stránky (bez fotky nebo bez barev): vygenerují se s noindex, ale nejsou v sitemapě ani ve výpisech
  for (const p of built) p.weak = !p.img || !(p.colors || []).length;
  const all = built.filter((p) => !p.weak);
  const nameN = {};
  for (const p of built) { const k = p.full + ' – ' + p.type; nameN[k] = (nameN[k] || 0) + 1; }
  for (const k in nameN) if (nameN[k] > 1) DUP_NAMES.add(k);
  console.log(`vstup ${raw.length} záznamů, ${built.length} s cenou textilu, ${built.length - all.length} slabých (noindex), ${all.filter((p) => !p.x.print.rows.length).length} bez ceníku potisku`);
  fs.rmSync(OUT, { recursive: true, force: true });
  write('style.css', CSS.trim());
  write('CNAME', BASE.replace(/^https?:\/\//, ''));
  write('.nojekyll', '');
  const urls = [{ loc: BASE + '/', pri: '1.0' }];

  // produkty
  for (const p of built) { write(p.path.slice(1) + 'index.html', productPage(p, all)); if (!p.weak) urls.push({ loc: p.url, pri: '0.8', img: p.img }); }

  // kategorie + značky
  for (const [key, c] of Object.entries(CATS)) {
    const items = all.filter((p) => p.cat === key);
    if (!items.length) continue;
    const h1 = mostlyPrint(items) ? c.h1 : dropPrint(c.h1), some = someNoPrint(items), print = mostlyPrint(items);
    c.shown = h1;
    const brands = [...new Set(items.map((p) => p.brand))];
    const brandLinks = `<p>${brands.map((b) => `<a class="badge" href="/${c.slug}/${slugify(b)}/">${esc(b)} (${items.filter((p) => p.brand === b).length})</a>`).join('')}</p>`;
    urls.push(...writeList(`/${c.slug}/`, {
      title: `${h1} od 10 kusů | Markmade`,
      desc: trunc(`${h1} od 10 kusů. ${items.length} modelů, ${print ? `ceny textilu i potisku${some ? '' : ' u každého'}. Sítotisk, DTF i DTG z vlastní dílny.` : `ceny podle množství u každého. ${items.every((p) => p.noPrint) ? 'Dodáváme je' : 'Většinu dodáváme'} bez potisku jako doplněk k potištěnému textilu.`}`, 158),
      h1,
      introHtml: `<p>Vyberte si ${esc(c.noun)} z nabídky značek ${esc(brands.join(', '))}. U každého modelu najdete parametry, barvy${print ? ', ' : ' '}${print ? 'ceny textilu podle množství i ceník potisku' : 'a ceny podle množství'}. ${print ? 'Zakázky realizujeme od 10 kusů ve vlastní tiskové výrobě.' : 'Objednáte od 10 kusů celkem.'}${noPrintNote(items)}</p><p>${c.main ? `<a href="${c.main}">Více o potisku: ${esc(c.noun)}</a> · ` : ''}<a href="${c.catalog}">Celá kategorie v online katalogu s filtry</a></p>`,
      extraHtml: `<h2>Značky</h2>${brandLinks}<h2>Modely</h2>`,
      crumbs: [{ name: 'Katalog textilu', url: BASE + '/' }, { name: c.name, url: `${BASE}/${c.slug}/` }], items,
    }, '0.9'));
    for (const b of brands) {
      const bi = items.filter((p) => p.brand === b), bp = mostlyPrint(bi), sp1 = bp ? ' s potiskem' : '';
      urls.push(...writeList(`/${c.slug}/${slugify(b)}/`, {
        title: [`${c.name} ${b}${sp1} od 10 kusů | Markmade`, `${c.name} ${b}${sp1} | Markmade`, `${c.name} ${b} | Markmade`].find((x) => x.length <= 62),
        desc: trunc(`${c.name} značky ${b}${sp1} od 10 kusů. ${bi.length} ${plural(bi.length, 'model', 'modely', 'modelů')}, ${bp ? 'ceny textilu i potisku hned. Sítotisk, DTF a DTG z vlastní dílny.' : 'ceny podle množství hned. Dodáváme bez potisku jako doplněk k potištěnému textilu.'}`, 158),
        h1: `${c.name} ${b}${sp1}`,
        introHtml: `<p>Nabízíme ${bi.length} ${plural(bi.length, 'model', 'modely', 'modelů')} značky ${esc(b)} v kategorii ${esc(c.name.toLowerCase())}. Vyberte si a zjistěte cenu textilu podle množství${bp ? ' i cenu potisku' : ''}.${noPrintNote(bi)}</p>${BRAND_PAGES[b] ? `<p><a href="${MAIN}/${BRAND_PAGES[b]}/">Vše o textilu ${esc(b)} s potiskem</a>${c.main ? ` · <a href="${c.main}">Více o potisku: ${esc(c.noun)}</a>` : ''}</p>` : ''}`,
        crumbs: [{ name: 'Katalog textilu', url: BASE + '/' }, { name: c.name, url: `${BASE}/${c.slug}/` }, { name: b, url: `${BASE}/${c.slug}/${slugify(b)}/` }], items: bi,
      }, '0.7'));
    }
  }

  // tematické přehledy
  for (const h of HUBS) {
    const items = all.filter((p) => (p.tags || []).includes(h.tag));
    if (!items.length) continue;
    h.n = items.length;
    urls.push(...writeList(`/${h.slug}/`, {
      title: `${h.h1.replace(' a logem', '')} od 10 kusů | Markmade`.replace(/^(.{0,200})$/, '$1'),
      desc: trunc(`${h.h1} od 10 kusů. ${items.length} modelů, ceny textilu i potisku${someNoPrint(items) ? '' : ' u každého'}. Vlastní dílna: sítotisk, DTF a DTG.`, 158),
      h1: h.h1,
      introHtml: `<p>${esc(h.intro)}${noPrintNote(items)}</p><p>${h.main ? `<a href="${h.main}">Více o službě na hlavním webu</a> · ` : ''}<a href="${h.catalog}">Filtrovat v online katalogu</a></p>`,
      extraHtml: '<h2>Modely</h2>',
      crumbs: [{ name: 'Katalog textilu', url: BASE + '/' }, { name: h.name, url: `${BASE}/${h.slug}/` }], items,
    }, '0.8'));
  }

  // úvodní stránka
  const catCards = Object.entries(CATS).map(([k, c]) => {
    const n = all.filter((p) => p.cat === k).length; const first = all.find((p) => p.cat === k);
    return n ? `<li class="card"><a href="/${c.slug}/"><div class="pic"><img src="${first.thumbs[0] || first.img}" alt="${esc(c.shown || c.h1)}" width="400" height="400" loading="lazy"></div><div class="t"><b>${esc(c.shown || c.h1)}</b><span>${n} ${plural(n, 'model', 'modely', 'modelů')} v přehledu</span></div></a></li>` : '';
  }).join('');
  const hb = breadcrumbs([{ name: 'Katalog textilu', url: BASE + '/' }]);
  write('index.html', layout({
    title: 'Katalog textilu k potisku od 10 kusů | Markmade',
    desc: 'Trička, mikiny, polokošile, pracovní oděvy a čepice k potisku od 10 kusů. Ceny textilu i potisku u každého modelu, vlastní tisková výroba.',
    canonical: BASE + '/', ogImage: all[0].img,
    ld: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Markmade – katalog textilu k potisku', url: BASE + '/', publisher: { '@type': 'Organization', name: 'Markmade', legalName: 'Mark made agency s.r.o.', url: MAIN + '/' } }],
    body: `<h1>Katalog textilu k potisku od 10 kusů</h1>
<p>Vyberte trička, mikiny, polokošile, bundy, čepice nebo pracovní oděvy – celkem ${all.length} modelů. U každého najdete parametry, barvy, ceny textilu podle množství a ceník potisku. Potisk provádíme ve vlastní dílně sítotiskem, DTF i DTG.</p>
<p><a class="btn" href="${MAIN}/onlinekatalog/">Otevřít online katalog s filtry</a><a class="btn alt" href="${MAIN}/kontakt/">Nezávazná poptávka</a></p>
<ul class="cards">${catCards}</ul>
<h2>Podle použití</h2>
<p>${HUBS.filter((h) => h.n).map((h) => `<a class="badge" href="/${h.slug}/">${esc(h.name)} (${h.n})</a>`).join('')}</p>`,
  }));

  // přesměrování z adres modelů přesunutých do správné kategorie (GitHub Pages neumí 301 → meta refresh + canonical, noindex)
  for (const [old, url] of MOVED) write(old.slice(1) + 'index.html', `<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Přesunuto</title><link rel="canonical" href="${url}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${url}"></head><body><h1>Stránka se přesunula</h1><p><a href="${url}">Pokračovat na novou adresu</a></p></body></html>`);
  if (MOVED.length) console.log('přesunuto do správné kategorie:', MOVED.map((m) => m[0] + ' → ' + m[1]).join(', '));

  // sitemap, robots, 404
  // bez lastmod: týdenní přegenerování by měnilo datum všem URL a Google by mu přestal věřit; produkty i s fotkou (image sitemap)
  // od 4. 11. 2026 index se dvěma soubory (v Search Console je pak vidět indexace zvlášť pro přehledy a produkty);
  // další strany stránkování (strana-N) v sitemapě nejsou – Google je najde z odkazů, sitemapa má nést jen hlavní stránky
  const urlset = (list) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${list.map((u) => `<url><loc>${u.loc}</loc>${u.img ? `<image:image><image:loc>${esc(u.img)}</image:loc></image:image>` : ''}<priority>${u.pri}</priority></url>`).join('\n')}\n</urlset>\n`;
  const main = urls.filter((u) => !/\/strana-\d+\/$/.test(u.loc));
  write('sitemap-prehledy.xml', urlset(main.filter((u) => !u.img)));
  write('sitemap-produkty.xml', urlset(main.filter((u) => u.img)));
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['sitemap-prehledy.xml', 'sitemap-produkty.xml'].map((f) => `<sitemap><loc>${BASE}/${f}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);
  write('404.html', layout({ title: 'Stránka nenalezena | Markmade', desc: 'Stránka nebyla nalezena.', canonical: BASE + '/', body: '<h1>Stránka nenalezena</h1><p><a href="/">Zpět do katalogu textilu</a></p>' }).replace('<meta name="robots" content="index,follow,max-image-preview:large">', '<meta name="robots" content="noindex">'));

  console.log(`hotovo: ${all.length} produktů, ${urls.length} URL v sitemapě, výstup ${OUT}`);
})();

const fs = require('node:fs');
const path = require('node:path');

function readServerPrices() {
  const file = path.join(__dirname, '..', 'server-prices.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function printTable(policy) {
  const { sizes, tiers, inq, small } = policy || {};
  if (!Array.isArray(sizes) || sizes.length !== 3 ||
      !sizes.every((size) => typeof size === 'string' && size.trim()) ||
      !Array.isArray(tiers) || tiers.length !== 4 || inq !== 100 ||
      !tiers.every((tier, i) => Array.isArray(tier) && [[5], [10], [20, 25], [50]][i].includes(tier[0]) &&
        Array.isArray(tier[1]) && tier[1].length === sizes.length &&
        tier[1].every((price) => Number.isInteger(price) && price > 0))) {
    throw new Error('Serverový ceník potisku chybí nebo má neplatná pásma.');
  }
  // 1–4 stejné potisky (a jména nebo čísla) mají od 22. 12. 2026 vlastní cenu; starší server ji neposílá
  if (small && (small.to !== tiers[0][0] - 1 || !Array.isArray(small.prices) || small.prices.length !== sizes.length ||
      !small.prices.every((price, i) => Number.isInteger(price) && price >= tiers[0][1][i]))) {
    throw new Error('Cena za 1–4 stejné potisky je neplatná.');
  }
  return {
    cols: sizes,
    small: small ? { range: `1–${small.to}`, vals: small.prices } : null,
    rows: tiers.map(([from, vals], i) => ({ range: `${from}–${(tiers[i + 1]?.[0] ?? inq) - 1}`, vals })),
  };
}

function sizeKey(label) {
  return label.trim().toUpperCase().replace(/\s+/g, '').replaceAll('×', 'X').replace(/CM$/, '');
}

function applyPrintPrices(parsed, server) {
  const indexOf = (size) => {
    const value = sizeKey(size);
    return server.cols.findIndex((label) => {
      const key = sizeKey(label);
      const [format, dimensions] = key.split('(');
      return value === key || value === format ||
        (dimensions && value === sizeKey(dimensions.slice(0, -1)));
    });
  };
  const indices = [...new Set(parsed.print.cols.map(indexOf).filter((i) => i >= 0))].sort((a, b) => a - b);
  parsed.print = {
    cols: indices.map((i) => server.cols[i]),
    small: indices.length && server.small ? { range: server.small.range, vals: indices.map((i) => server.small.vals[i]) } : null,
    rows: indices.length ? server.rows.map(({ range, vals }) => ({ range, vals: indices.map((i) => vals[i]) })) : [],
  };
  for (const placement of parsed.placements) {
    const index = indexOf(placement.size);
    placement.net = index < 0 ? null : server.rows[0].vals[index];
  }
}

module.exports = { readServerPrices, printTable, applyPrintPrices };

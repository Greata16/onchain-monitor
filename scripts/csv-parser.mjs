import fs from 'node:fs';

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, embedded commas,
 * escaped double quotes (""), and LF/CRLF line endings.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0];

  return rows.slice(1).map((cells, idx) => {
    const obj = { index: idx + 1 };
    headers.forEach((h, colIdx) => {
      obj[h] = cells[colIdx] ?? '';
    });
    return obj;
  });
}

export function loadWatchlist(csvPath) {
  const raw = fs.readFileSync(csvPath, 'utf8');
  const entries = parseCsv(raw);
  return entries.map((entry) => {
    const addrLower = entry.address.toLowerCase();
    const isHyperliquid =
      entry.label_cn.includes('Hyperliquid') ||
      entry.why_watch.includes('Hyperliquid') ||
      entry.suggested_alert_threshold.includes('HyperCore');
    const isStablecoinContract =
      addrLower === '0xdac17f958d2ee523a2206206994597c13d831ec7' ||
      addrLower === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
    const isBinanceNewCold = entry.category === 'Binance新冷钱包';
    const isInferred = entry.label_cn.includes('推断') || isBinanceNewCold;
    const sources = entry.source_url
      .split(/\s*;\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      ...entry,
      addressKey: entry.chain === 'ETH' ? addrLower : entry.address,
      isHyperliquid,
      isStablecoinContract,
      isBinanceNewCold,
      isInferred,
      sources,
    };
  });
}

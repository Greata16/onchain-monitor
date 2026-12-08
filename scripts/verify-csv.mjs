#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWatchlist } from './csv-parser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '..', 'data', 'smart-money-watchlist.csv');

const list = loadWatchlist(csvPath);
const byChain = list.reduce((acc, item) => {
  acc[item.chain] = (acc[item.chain] || 0) + 1;
  return acc;
}, {});

console.log('Total addresses:', list.length, byChain);
if (list.length !== 53 || byChain.BTC !== 30 || byChain.ETH !== 22 || byChain.SOL !== 1) {
  console.error('Watchlist count mismatch! Expected 53 (BTC:30, ETH:22, SOL:1)');
  process.exit(1);
}

const seen = new Set();
for (const item of list) {
  if (!item.address || !item.label_cn || !item.source_url) {
    console.error('Missing required fields in row:', item.index, item.address);
    process.exit(1);
  }
  if (seen.has(item.addressKey)) {
    console.error('Duplicate address detected:', item.address);
    process.exit(1);
  }
  seen.add(item.addressKey);
}
console.log('CSV verification passed: 53 unique verified addresses with sources.');

// Pages are newest first. A failed or non-progressing page must never advance the checkpoint.
export async function collectSince(readPage, idOf, checkpoint, baseline, size) {
  const rows = [];
  let before;
  while (true) {
    const page = await readPage(before);
    if (!Array.isArray(page)) throw new Error('Invalid transaction history');
    const stop = checkpoint ? page.findIndex(row => idOf(row) === checkpoint) : -1;
    rows.push(...(stop < 0 ? page : page.slice(0, stop)));
    if (baseline || stop >= 0 || page.length < size) return rows;
    const next = idOf(page.at(-1));
    if (!next || next === before) throw new Error('Transaction history did not advance');
    before = next;
  }
}

export function solTransfers(tx, address, signature) {
  if (!tx?.meta || !tx.transaction?.message) throw new Error('Missing Solana transaction detail');
  if (tx.meta.err) return [];
  const all = [...tx.transaction.message.instructions,
    ...(tx.meta.innerInstructions ?? []).flatMap(group => group.instructions)];
  return all.flatMap(ix => {
    const info = ix.parsed?.info;
    if (ix.program !== 'system' || !['transfer', 'transferWithSeed'].includes(ix.parsed?.type)
      || info?.source !== address || info.destination === address || !info.destination) return [];
    return [{txid: signature, asset: 'SOL', direction: 'out', amount: Number(info.lamports) / 1e9,
      counterpartyAddr: info.destination, confirmed: true, timestampMs: tx.blockTime * 1000}];
  });
}

export async function scanBlockPages(count, read, visit) {
  if (!Number.isInteger(count) || count < 1) throw new Error('Invalid BTC block transaction count');
  for (let offset = 0; offset < count; offset += 25) {
    const page = await read(offset);
    if (!Array.isArray(page) || page.length !== Math.min(25, count - offset)) {
      throw new Error('Incomplete BTC block page at ' + offset);
    }
    for (const tx of page) visit(tx);
  }
}

// Read both balances at explicit finalized block heights. Find the last block at or before the cutoff.
export async function poolWindow(address, rpc) {
  const block = height => rpc('eth_getBlockByNumber', [height, false]);
  const hex = n => '0x' + n.toString(16);
  const head = await block('finalized');
  const end = Number(BigInt(head.number));
  const target = Number(BigInt(head.timestamp)) - 86400;
  let hi = end, lo = Math.max(0, end - 9000);
  while (Number(BigInt((await block(hex(lo))).timestamp)) > target && lo > 0) lo = Math.max(0, lo - 9000);
  while (hi - lo > 1) {
    const mid = Math.floor((hi + lo) / 2);
    if (Number(BigInt((await block(hex(mid))).timestamp)) <= target) lo = mid;
    else hi = mid;
  }
  const [startWei, endWei] = await Promise.all([lo, end].map(h => rpc('eth_getBalance', [address, hex(h)])));
  const diff = BigInt(startWei) - BigInt(endWei);
  return {startBlock: lo, endBlock: end, endTime: Number(BigInt(head.timestamp)) * 1000,
    netOutEth: Number(diff) / 1e18, high: diff >= 5000n * 10n ** 18n};
}

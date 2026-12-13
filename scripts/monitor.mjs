#!/usr/bin/env node
/**
 * Multi-chain On-Chain Monitoring Engine
 * Strictly implements rules/onchain-monitoring-rules.md against
 * data/smart-money-watchlist.csv (53 verified addresses: BTC 30 / ETH 22 / SOL 1).
 *
 * Usage:
 *   node scripts/monitor.mjs                 # Run full watchlist monitor
 *   node scripts/monitor.mjs --scan-blocks   # Also scan latest BTC block for P2PK / >5yr dormant inputs
 *   node scripts/monitor.mjs --chains=ETH    # Filter chains (BTC,ETH,SOL)
 *   node scripts/monitor.mjs --daily-summary # Emit daily 20:00 UTC+8 summary push
 */

import { collectSince, solTransfers, scanBlockPages, poolWindow } from './coverage.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWatchlist } from './csv-parser.mjs';
import {
  USDT_CONTRACT,
  USDC_CONTRACT,
  eventKey,
  buildWatchlistLookup,
  consolidateAlerts,
  evaluateEvent,
  formatNumber,
  formatUsd,
  formatUtc8,
  shortAddr,
  addressExplorerUrl,
  arkmAddressUrl,
} from './rules-engine.mjs';
import { pagesUntil, supplyEvents, rollingAlert } from './history.mjs';
import { deliver, pushMessage } from './notifier.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CSV_PATH = path.join(ROOT, 'data', 'smart-money-watchlist.csv');
const STATE_PATH = path.join(ROOT, 'data', 'state.json');
const SEEN_PATH = path.join(ROOT, 'data', 'seen.json');
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOT_PATH = path.join(DATA_DIR, 'snapshot.json');
const ALERTS_PATH = path.join(DATA_DIR, 'alerts.json');

const USER_AGENT = 'onchain-monitor/1.0 (+https://github.com/greata16/onchain-monitor)';

const args = process.argv.slice(2);
const SCAN_BLOCKS = args.includes('--scan-blocks') || process.env.SCAN_BLOCKS === 'true';
const DAILY_SUMMARY = args.includes('--daily-summary') || process.env.DAILY_SUMMARY === 'true';
const chainsArg = args.find((a) => a.startsWith('--chains='));
const ENABLED_CHAINS = chainsArg
  ? new Set(chainsArg.split('=')[1].toUpperCase().split(','))
  : new Set(['BTC', 'ETH', 'SOL']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error("Unreadable state: "+filePath,{cause:error});
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

async function fetchJsonWithRetry(url, options = {}, { retries = 3, baseDelayMs = 800, timeoutMs = 15000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(options.headers || {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${txt.slice(0, 120)}`);
      }
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch (err) {
      lastError = err;
      if (attempt < retries - 1) {
        await sleep(baseDelayMs * 2 ** attempt);
      }
    }
  }
  throw lastError;
}

// ---------- Live Prices ----------
async function fetchPrices() {
  const prices = { BTC: 0, ETH: 0, SOL: 0, source: 'fallback', updatedAt: new Date().toISOString() };

  // Primary: CoinGecko free simple price
  try {
    const cg = await fetchJsonWithRetry(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd',
      {},
      { retries: 2, timeoutMs: 10000 }
    );
    if (cg?.bitcoin?.usd && cg?.ethereum?.usd && cg?.solana?.usd) {
      return {
        BTC: Number(cg.bitcoin.usd),
        ETH: Number(cg.ethereum.usd),
        SOL: Number(cg.solana.usd),
        source: 'coingecko',
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('[Prices] CoinGecko failed:', err.message);
  }

  // Fallback 1: Coinbase spot API
  try {
    const [btc, eth, sol] = await Promise.all([
      fetchJsonWithRetry('https://api.coinbase.com/v2/prices/BTC-USD/spot', {}, { retries: 2, timeoutMs: 8000 }),
      fetchJsonWithRetry('https://api.coinbase.com/v2/prices/ETH-USD/spot', {}, { retries: 2, timeoutMs: 8000 }),
      fetchJsonWithRetry('https://api.coinbase.com/v2/prices/SOL-USD/spot', {}, { retries: 2, timeoutMs: 8000 }),
    ]);
    return {
      BTC: Number(btc?.data?.amount || 0),
      ETH: Number(eth?.data?.amount || 0),
      SOL: Number(sol?.data?.amount || 0),
      source: 'coinbase',
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn('[Prices] Coinbase failed:', err.message);
  }

  // Fallback 2: Binance public ticker
  try {
    const tickers = await fetchJsonWithRetry(
      'https://api.binance.com/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22,%22ETHUSDT%22,%22SOLUSDT%22%5D',
      {},
      { retries: 2, timeoutMs: 8000 }
    );
    if (Array.isArray(tickers)) {
      for (const t of tickers) {
        if (t.symbol === 'BTCUSDT') prices.BTC = Number(t.price);
        if (t.symbol === 'ETHUSDT') prices.ETH = Number(t.price);
        if (t.symbol === 'SOLUSDT') prices.SOL = Number(t.price);
      }
      prices.source = 'binance';
      return prices;
    }
  } catch (err) {
    console.warn('[Prices] Binance failed:', err.message);
  }

  return prices;
}

// ---------- BTC Collector (mempool.space + blockstream.info fallback) ----------
const BTC_BASES = ['https://mempool.space/api', 'https://blockstream.info/api'];

async function btcGet(endpoint, { retries = 2, timeoutMs = 10000 } = {}) {
  let lastErr;
  for (const base of BTC_BASES) {
    try {
      const data = await fetchJsonWithRetry(`${base}${endpoint}`, {}, { retries, baseDelayMs: 600, timeoutMs });
      return { data, provider: base.includes('mempool') ? 'mempool.space' : 'blockstream.info' };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

function summarizeBtcTx(tx, address) {
  let inSats = 0;
  let outSats = 0;
  const senderAddrs = new Set();
  const receiverAddrs = new Set();

  for (const vin of tx.vin || []) {
    const prev = vin.prevout;
    if (!prev) continue;
    if (prev.scriptpubkey_address === address) {
      outSats += Number(prev.value || 0);
    } else if (prev.scriptpubkey_address) {
      senderAddrs.add(prev.scriptpubkey_address);
    }
  }

  for (const vout of tx.vout || []) {
    if (vout.scriptpubkey_address === address) {
      inSats += Number(vout.value || 0);
    } else if (vout.scriptpubkey_address) {
      receiverAddrs.add(vout.scriptpubkey_address);
    }
  }

  const netSats = inSats - outSats;
  const direction = netSats >= 0 ? 'in' : 'out';
  const amount = Math.abs(netSats) / 1e8;
  const counterpartyAddr =
    direction === 'out' ? [...receiverAddrs][0] || '' : [...senderAddrs][0] || '';
  const confirmed = Boolean(tx.status?.confirmed);
  const timestampMs = tx.status?.block_time ? tx.status.block_time * 1000 : Date.now();

  return {
    txid: tx.txid,
    direction,
    amount,
    asset: 'BTC',
    confirmed,
    blockHeight: tx.status?.block_height || null,
    timestampMs,
    counterpartyAddr,
  };
}

async function fetchBtcAddress(item, previous) {
  const { data: info, provider } = await btcGet(`/address/${item.address}`);
  await sleep(550); // Rule 5: mempool.space interval >= 0.5s

  if(info?.chain_stats?.funded_txo_sum==null) throw Error('Missing BTC stats');
  const chainFunded = Number(info?.chain_stats?.funded_txo_sum || 0);
  const chainSpent = Number(info?.chain_stats?.spent_txo_sum || 0);
  const mempoolFunded = Number(info?.mempool_stats?.funded_txo_sum || 0);
  const mempoolSpent = Number(info?.mempool_stats?.spent_txo_sum || 0);
  const balanceBtc = (chainFunded - chainSpent) / 1e8;
  const mempoolDeltaBtc = (mempoolFunded - mempoolSpent) / 1e8;
  const txCount = Number(info?.chain_stats?.tx_count || 0);

  const checkpoint = previous?.btcConfirmedCursor ?? previous?.recentTxs?.find(tx => tx.confirmed)?.txid ?? previous?.lastTxid;
  const pending = (await btcGet(`/address/${item.address}/txs/mempool`)).data;
  await sleep(550);
  const confirmed = await collectSince(async before => {
    const suffix = before ? '/' + before : '';
    const { data } = await btcGet(`/address/${item.address}/txs/chain${suffix}`);
    await sleep(550);
    return data;
  }, tx => tx.txid, checkpoint, !previous, 25);
  let btcWindow;
  if(item.category==='交易所冷钱包') {
    const cutoff=Date.now()-86400000;
    const rows=[...confirmed];
    if(!previous?.btcWindow) {
      let before;
      rows.length=0;
      do {
        const page=(await btcGet('/address/'+item.address+'/txs/chain'+(before?'/'+before:''))).data;
        if(!Array.isArray(page)) throw Error('Bad BTC history');
        rows.push(...page);
        if(page.length<25 || page.at(-1).status.block_time*1000<cutoff) break;
        const next=page.at(-1).txid;
        if(!next || next===before) throw Error('Invalid BTC cursor');
        before=next;
        await sleep(550);
      } while(true);
    }
    const entries=new Map(previous?.btcWindow?.entries ?? []);
    for(const row of rows) {
      const tx=summarizeBtcTx(row,item.address);
      entries.set(tx.txid,[tx.timestampMs,Math.round(tx.amount*1e8)*(tx.direction==='out'?-1:1)]);
    }
    const active=[...entries].filter(([,entry])=>entry[0]>=cutoff);
    btcWindow={entries:active,net:active.reduce((sum,[,entry])=>sum+entry[1],0)/1e8};
  }
  const recentTxs = [...pending, ...confirmed].map(tx => summarizeBtcTx(tx, item.address));
  return {
    provider,
    balance: balanceBtc,
    btcWindow,
    balanceAsset: 'BTC',
    mempoolDelta: mempoolDeltaBtc,
    txCount,
    lastTxid: confirmed[0]?.txid ?? checkpoint ?? null,
    lastActiveMs: recentTxs[0]?.timestampMs || null,
    recentTxs,
  };
}

// Section 5: Early miner (2009-2010 P2PK) & >5yr dormant block scanner
async function scanLatestBtcBlocks(prevScannedHeight, prices) {
  const result = {
    scannedBlocks: [],
    latestTipHeight: null,
    p2pkHits: [],
    minerNewAddresses: [],
    note: '仅标注“2009–2010年区块奖励 / P2PK输入”，绝不直接判定为中本聪。',
  };

  const { data: tipHeightRaw } = await btcGet('/blocks/tip/height');
  const tipHeight = Number(tipHeightRaw);
  if(!Number.isSafeInteger(tipHeight) || tipHeight<1) throw Error("Invalid BTC tip");
  result.latestTipHeight = tipHeight;
  await sleep(550);

  const startHeight = prevScannedHeight == null ? tipHeight : prevScannedHeight + 1;
  // Bound work by complete blocks and resume from the last completed height.
  for (let h = startHeight; h <= Math.min(tipHeight, startHeight + 2); h += 1) {
    const { data: blockHash } = await btcGet(`/block-height/${h}`);
    await sleep(550);
    let blockP2pkSats = 0;
    let blockP2pkTxs = 0;

    const { data: header } = await btcGet(`/block/${blockHash}`);
    await scanBlockPages(header.tx_count, async offset => {
      await sleep(550);
      return (await btcGet(`/block/${blockHash}/txs/${offset}`)).data;
    }, tx => {
        const p2pkInputs = (tx.vin || []).filter(
          (v) => v.prevout && v.prevout.scriptpubkey_type === 'p2pk'
        );
        if (p2pkInputs.length > 0) {
          const sumSats = p2pkInputs.reduce((acc, v) => acc + Number(v.prevout.value || 0), 0);
          const btcAmount = sumSats / 1e8;
          blockP2pkSats += sumSats;
          blockP2pkTxs += 1;

          const outAddrs = (tx.vout || [])
            .map((o) => o.scriptpubkey_address)
            .filter(Boolean);

          result.p2pkHits.push({
            blockHeight: h,
            txid: tx.txid,
            btcAmount,
            usdValue: Math.round(btcAmount * prices.BTC),
            inputCount: p2pkInputs.length,
            outputAddresses: outAddrs.slice(0, 5),
            explorerLink: `https://mempool.space/tx/${tx.txid}`,
          });
          for (const oa of outAddrs.slice(0, 3)) {
            result.minerNewAddresses.push({
              address: oa,
              blockHeight: h,
              txid: tx.txid,
              btcAmount,
            });
          }
        }
    });

    result.scannedBlocks.push({
      height: h,
      hash: String(blockHash),
      p2pkTxs: blockP2pkTxs,
      p2pkBtc: blockP2pkSats / 1e8,
    });
  }

  return result;
}

// ---------- ETH / Stablecoin Collector (Blockscout V2) ----------
const BLOCKSCOUT_BASE = 'https://eth.blockscout.com/api/v2';

async function ethRpc(method,params) {
  let error;
  for (const url of ['https://ethereum-rpc.publicnode.com','https://eth.drpc.org']) {
    try {
      const res=await fetchJsonWithRetry(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})},{retries:1,timeoutMs:9000});
      if(res.result==null) throw Error(res.error?.message || 'Missing RPC result');
      return res.result;
    } catch(err) { error=err; }
  }
  throw error;
}

async function fetchEthAddress(item,previous,startedAt) {
  const since=previous?.ethSince ? Date.parse(previous.ethSince)-1800000 :
    previous?.updatedAt ? Date.parse(previous.updatedAt)-1800000 : startedAt;
  if (!Number.isFinite(since)) throw Error('Invalid ETH checkpoint');
  const readPage=async url=>{
    await sleep(200);
    return fetchJsonWithRetry(url,{}, {retries:2,timeoutMs:10000});
  };
  if (item.isStablecoinContract) {
    let height=previous?.supplyHeight;
    if (height==null && previous?.updatedAt) {
      const head=await ethRpc('eth_getBlockByNumber',['finalized',false]);
      const seconds=Number(BigInt(head.timestamp))-since/1000;
      height=Math.max(0,Number(BigInt(head.number))-Math.max(1,Math.ceil(seconds/12)+1));
    }
    return {provider:'Ethereum RPC',balance:null,balanceAsset:'ETH',isContract:true,
      ...await supplyEvents(item.addressKey,height,ethRpc)};
  }
  const addrInfo = await fetchJsonWithRetry(
    `${BLOCKSCOUT_BASE}/addresses/${item.address}`,
    {},
    { retries: 2, baseDelayMs: 600, timeoutMs: 9000 }
  );
  await sleep(180);

  if (!addrInfo?.hash && addrInfo?.coin_balance==null) throw Error('Missing ETH address data');
  const balanceEth = Number(addrInfo?.coin_balance || 0) / 1e18;
  const publicTag =
    addrInfo?.name ||
    addrInfo?.public_tags?.map((t) => t.display_name).filter(Boolean).join(', ') ||
    '';
  const isContract = Boolean(addrInfo?.is_contract);

  let usdtBalance = null;
  let usdcBalance = null;
  let recentTxs = [];
  let balanceWarning;

  // Fetch token balances for stablecoin/exchange addresses that hold large USDT/USDC
  const checkTokens =
    item.category === '稳定币/托管' || item.category === '交易所冷钱包' || item.category === '巨鲸/聪明钱' ||
    item.label_cn.includes('USDT') ||
    item.label_cn.includes('热钱包') ||
    item.suggested_alert_threshold.includes('USDT') ||
    item.suggested_alert_threshold.includes('稳定币');

  if (checkTokens) {
    try {
      const tokenBalances = await fetchJsonWithRetry(
        `${BLOCKSCOUT_BASE}/addresses/${item.address}/token-balances`,
        {},
        { retries: 1, baseDelayMs: 500, timeoutMs: 8000 }
      );
      await sleep(180);
      if(!Array.isArray(tokenBalances)) throw Error('Invalid balances');
      usdtBalance=0;
      usdcBalance=0;
      if (Array.isArray(tokenBalances)) {
        for (const tb of tokenBalances) {
          const tokenAddr = (tb.token?.address_hash || tb.token?.address)?.toLowerCase();
          const dec = Number(tb.token?.decimals || 6);
          if (tokenAddr === USDT_CONTRACT) {
            usdtBalance = Number(tb.value || 0) / 10 ** dec;
          } else if (tokenAddr === USDC_CONTRACT) {
            usdcBalance = Number(tb.value || 0) / 10 ** dec;
          }
        }
      }
    } catch (err) {
      balanceWarning="Token balances unavailable";
      console.warn(`[ETH] token-balances failed for ${shortAddr(item.address)}:`, err.message);
    }
  }

  // Recent ETH native transactions
  {
    const txs=await pagesUntil(BLOCKSCOUT_BASE+'/addresses/'+item.address+'/transactions',since,readPage);
    for (const tx of txs) {
      if (tx.status !== 'ok' && !(tx.status == null && tx.result==='success')) continue;
      const valEth = Number(tx.value || 0) / 1e18;
      if (valEth <= 0) continue;
      const from = tx.from?.hash?.toLowerCase() || '';
      const to = tx.to?.hash?.toLowerCase() || '';
      const direction = from === item.addressKey ? 'out' : 'in';
      recentTxs.push({
        txid: tx.hash,
        direction,
        amount: valEth,
        asset: 'ETH',
        confirmed: tx.status === 'ok' || tx.result === 'success',
        timestampMs: tx.timestamp ? Date.parse(tx.timestamp) : Date.now(),
        counterpartyAddr: direction === 'out' ? to : from,
        counterpartyTag: direction === 'out' ? tx.to?.name || '' : tx.from?.name || '',
      });
    }
  }

  // Recent ERC-20 transfers (for stablecoins & stETH)
  if (checkTokens || item.suggested_alert_threshold.includes('stETH')) {
    {
      const transfers=await pagesUntil(BLOCKSCOUT_BASE+'/addresses/'+item.address+'/token-transfers?type=ERC-20',since,readPage);
      for (const tr of transfers) {
        const sym = tr.token?.symbol || '';
        const contracts={USDT:USDT_CONTRACT,USDC:USDC_CONTRACT,stETH:'0xae7ab96520de3a18e5e111b5eaab095312d7fe84'};
        const contract=(tr.token?.address_hash || tr.token?.address || '').toLowerCase();
        if (!contracts[sym] || contracts[sym]!==contract) continue;
        const dec = Number(tr.total?.decimals || tr.token?.decimals || 6);
        const amount = Number(tr.total?.value || 0) / 10 ** dec;
        const from = tr.from?.hash?.toLowerCase() || '';
        const to = tr.to?.hash?.toLowerCase() || '';
        const direction = from === item.addressKey ? 'out' : 'in';
        recentTxs.push({
          txid: tr.tx_hash || tr.transaction_hash,
          direction,
          amount,
          asset: sym,
          confirmed: true,
          timestampMs: tr.timestamp ? Date.parse(tr.timestamp) : Date.now(),
          counterpartyAddr: direction === 'out' ? to : from,
          counterpartyTag: direction === 'out' ? tr.to?.name || '' : tr.from?.name || '',
        });
      }
    }
  }

  recentTxs.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

  return {
    provider: 'eth.blockscout.com',
    balance: balanceEth,
    balanceAsset: 'ETH',
    isContract,
    publicTag,
    usdtBalance,
    usdcBalance,
    txCount: null,
    lastTxid: recentTxs[0]?.txid || null,
    lastActiveMs: recentTxs[0]?.timestampMs || null,
    recentTxs,
    ethSince:new Date(startedAt).toISOString(),balanceWarning,
  };
}

// ---------- Hyperliquid Collector ----------
const HYPERLIQUID_INFO_URL = 'https://api.hyperliquid.xyz/info';

async function fetchHyperliquidAccount(address) {
  const state = await fetchJsonWithRetry(
    HYPERLIQUID_INFO_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'clearinghouseState', user: address }),
    },
    { retries: 3, baseDelayMs: 600, timeoutMs: 12000 }
  );
  await sleep(200);

  let recentFills = [];
  try {
    const fills = await fetchJsonWithRetry(
      HYPERLIQUID_INFO_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'userFills', user: address }),
      },
      { retries: 2, baseDelayMs: 600, timeoutMs: 12000 }
    );
    if (Array.isArray(fills)) {
      recentFills = fills.slice(0, 5).map((f) => ({
        coin: f.coin,
        side: f.side,
        px: Number(f.px || 0),
        sz: Number(f.sz || 0),
        notionalUsd: Number(f.px || 0) * Number(f.sz || 0),
        closedPnl: Number(f.closedPnl || 0),
        dir: f.dir || '',
        hash: f.hash || '',
        time: Number(f.time || 0),
      }));
    }
  } catch (err) {
    console.warn(`[Hyperliquid] userFills failed for ${shortAddr(address)}:`, err.message);
  }

  if (state?.marginSummary?.totalNtlPos==null) throw Error('Missing Hyperliquid positions');
  const accountValue = Number(state?.marginSummary?.accountValue || 0);
  const totalNtlPos = Number(state?.marginSummary?.totalNtlPos || 0);
  const withdrawable = Number(state?.withdrawable || 0);

  const positions = (state?.assetPositions || [])
    .map((ap) => ap.position)
    .filter((p) => p && Number(p.szi || 0) !== 0)
    .map((p) => {
      const szi = Number(p.szi || 0);
      return {
        coin: p.coin,
        side: szi > 0 ? 'LONG' : 'SHORT',
        size: Math.abs(szi),
        signedSize: szi,
        entryPx: Number(p.entryPx || 0),
        positionValue: Math.abs(Number(p.positionValue || 0)),
        unrealizedPnl: Number(p.unrealizedPnl || 0),
        leverage: p.leverage?.value ? `${p.leverage.value}x ${p.leverage.type || ''}`.trim() : '-',
        liquidationPx: p.liquidationPx ? Number(p.liquidationPx) : null,
      };
    });

  return {
    provider: 'api.hyperliquid.xyz',
    accountValue,
    totalNtlPos,
    withdrawable,
    positions,
    recentFills,
    lastFillTime: recentFills[0]?.time || null,
  };
}

// ---------- Solana Collector ----------
const SOL_RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];

async function solRpc(method, params) {
  let lastErr;
  for (const rpcUrl of SOL_RPCS) {
    try {
      const data = await fetchJsonWithRetry(
        rpcUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        },
        { retries: 2, baseDelayMs: 700, timeoutMs: 12000 }
      );
      if (data?.error) throw new Error(data.error.message || 'RPC error');
      return { data: data.result, provider: new URL(rpcUrl).hostname };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchSolAddress(item, previous) {
  const {data: balance, provider} = await solRpc('getBalance', [item.address, {commitment: 'finalized'}]);
  const signatures = await collectSince(async before => {
    const options = {limit: 100, commitment: 'finalized'};
    if (before) options.before = before;
    return (await solRpc('getSignaturesForAddress', [item.address, options])).data;
  }, sig => sig.signature, previous?.lastTxid, !previous, 100);
  const recentTxs = [];
  if (previous) {
    for (const sig of signatures) {
      if (sig.err) continue;
      const {data: tx} = await solRpc('getTransaction', [sig.signature,
        {encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'finalized'}]);
      recentTxs.push(...solTransfers(tx, item.address, sig.signature));
    }
  }
  return {provider, balance: balance.value / 1e9, balanceAsset: 'SOL', recentTxs,
    lastTxid: signatures[0]?.signature ?? previous?.lastTxid,
    lastActiveMs: signatures[0]?.blockTime * 1000 || previous?.lastActiveMs};
}

// ---------- Main Execution ----------
async function main() {
  const startedAt = Date.now();
  console.log(`[Monitor] Starting run at ${formatUtc8(startedAt)} (UTC+8)...`);

  const watchlist = loadWatchlist(CSV_PATH);
  const lookup = buildWatchlistLookup(watchlist);
  const prevState = readJsonSafe(STATE_PATH, {
    initialized: false,
    addresses: {},
    sourceFailures: {},
    sourceAlertedAt: {},
    lastScannedBlockHeight: null,
  });
  const workerFile=path.join(DATA_DIR,'miner.json');
  const worker=readJsonSafe(workerFile,{});
  if (args.includes('--miner-only')) {
    const cursor=Math.max(worker.height || 0,prevState.lastScannedBlockHeight || 0) || null;
    const batch=await scanLatestBtcBlocks(cursor,{BTC:0});
    const height=batch.scannedBlocks.at(-1)?.height ?? cursor;
    if (height==null || height===cursor) return;
    const unconsumed=(worker.batches || []).filter(b=>b.scannedBlocks.at(-1).height>(prevState.lastScannedBlockHeight ?? -1));
    writeJson(workerFile,{height,batches:[...unconsumed,batch]});
    console.log('Miner scan complete through',height,'tip',batch.latestTipHeight);
    return;
  }
  const today=formatUtc8(startedAt).slice(0,10);
  const sendSummary=DAILY_SUMMARY || (args.includes('--auto-summary') &&
    formatUtc8(startedAt).slice(11,16)>='20:00' && prevState.lastSummary!==today);
  const seen = readJsonSafe(SEEN_PATH, {});
  const existingAlerts = readJsonSafe(ALERTS_PATH, []);

  const isBaselineRun = !prevState.initialized;
  const prices = await fetchPrices();
  console.log(
    `[Prices] BTC=$${formatNumber(prices.BTC, 0)}, ETH=$${formatNumber(prices.ETH, 0)}, SOL=$${formatNumber(prices.SOL, 2)} (${prices.source})`
  );

  const sourceHealth = {
    prices: { ok: prices.BTC > 0, provider: prices.source, errors: 0 },
    btc: { ok: true, provider: 'mempool.space', success: 0, errors: 0 },
    eth: { ok: true, provider: 'eth.blockscout.com', success: 0, errors: 0 },
    hyperliquid: { ok: true, provider: 'api.hyperliquid.xyz', success: 0, errors: 0 },
    sol: { ok: true, provider: 'solana-rpc.publicnode.com', success: 0, errors: 0 },
  };

  const rawNewAlerts = [];
  // Migrate 0-conf entries recorded by the old shared pending/confirmed key.
  if(!prevState.separateConfirmations) {
    for(const [key,record] of Object.entries(prevState.addresses || {})) {
      for(const tx of record.recentTxs || []) {
        if(tx.asset!=='BTC' || tx.confirmed!==false) continue;
        const id='BTC:'+tx.txid+':'+key;
        if(seen[id]) { seen[id+':pending']=seen[id]; delete seen[id]; }
      }
    }
  }
  const nextAddressesState = { ...(prevState.addresses || {}) };

  const fetchedByKey = new Map();

  async function processSingleItem(item) {
    let chainData = null;
    let hlData = null;
    let fetchError = null;
    try {
      if (item.chain === 'BTC') {
        chainData = await fetchBtcAddress(item, prevState.addresses?.[item.addressKey]);
        sourceHealth.btc.success += 1;
        sourceHealth.btc.provider = chainData.provider;
      } else if (item.chain === 'ETH') {
        try {
          chainData = await fetchEthAddress(item,prevState.addresses?.[item.addressKey],startedAt);
        } catch(error) {
          if (!item.isHyperliquid) throw error;
          fetchError=error.message;
          sourceHealth.eth.errors++;
        }
        if (chainData?.balanceWarning) {
          fetchError=chainData.balanceWarning;
          sourceHealth.eth.errors++;
        } else if(chainData) sourceHealth.eth.success += 1;
        if (item.isHyperliquid) {
          try {
            hlData = await fetchHyperliquidAccount(item.address);
            sourceHealth.hyperliquid.success += 1;
          } catch (hlErr) {
            fetchError='Hyperliquid unavailable';
            sourceHealth.hyperliquid.errors += 1;
            console.warn(`[Hyperliquid] ${shortAddr(item.address)} failed:`, hlErr.message);
          }
        }
      } else if (item.chain === 'SOL') {
        chainData = await fetchSolAddress(item, prevState.addresses?.[item.addressKey]);
        sourceHealth.sol.success += 1;
        sourceHealth.sol.provider = chainData.provider;
      }
    } catch (err) {
      fetchError = err.message;
      if (item.chain === 'BTC') sourceHealth.btc.errors += 1;
      if (item.chain === 'ETH') sourceHealth.eth.errors += 1;
      if (item.chain === 'SOL') sourceHealth.sol.errors += 1;
      console.warn(`[${item.chain}] Error fetching ${item.label_cn} (${shortAddr(item.address)}):`, err.message);
    }
    fetchedByKey.set(item.addressKey, { chainData, hlData, fetchError });
  }

  // Run independent chains in parallel while respecting per-provider rate limits
  if(args.includes('--auto-btc') && Date.now()-Date.parse(prevState.lastBtcRun || 0)<570000 && prevState.lastBtcRun) {
    ENABLED_CHAINS.delete('BTC');
  }
  const btcItems = watchlist.filter((i) => i.chain === 'BTC' && ENABLED_CHAINS.has('BTC'));
  const ethItems = watchlist.filter((i) => i.chain === 'ETH' && ENABLED_CHAINS.has('ETH'));
  const solItems = watchlist.filter((i) => i.chain === 'SOL' && ENABLED_CHAINS.has('SOL'));

  const runBtc = async () => {
    for (let idx = 0; idx < btcItems.length; idx += 1) {
      await processSingleItem(btcItems[idx]);
      if ((idx + 1) % 10 === 0 || idx === btcItems.length - 1) {
        console.log(`[BTC] ${idx + 1}/${btcItems.length} fetched`);
      }
    }
  };

  const runEth = async () => {
    // 2-way polite concurrency against Blockscout + Hyperliquid
    const queue = [...ethItems];
    let done = 0;
    const worker = async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        await processSingleItem(item);
        done += 1;
        if (done % 10 === 0 || done === ethItems.length) {
          console.log(`[ETH/HL] ${done}/${ethItems.length} fetched`);
        }
      }
    };
    await Promise.all([worker(), worker()]);
  };

  const runSol = async () => {
    for (const item of solItems) {
      await processSingleItem(item);
    }
    if (solItems.length) console.log(`[SOL] ${solItems.length}/${solItems.length} fetched`);
  };

  await Promise.all([runBtc(), runEth(), runSol()]);

  const oldRecords=new Map((readJsonSafe(SNAPSHOT_PATH,{}).addresses || []).map(r=>[r.addressKey,r]));
  const results = [];
  for (const item of watchlist) {
    if (!ENABLED_CHAINS.has(item.chain)) {
      const prev = prevState.addresses?.[item.addressKey];
      if(oldRecords.has(item.addressKey)){
        results.push({...oldRecords.get(item.addressKey),cached:true});
        continue;
      }
      results.push({
        ...item,
        status: 'skipped',
        balance: prev?.balance ?? null,
        usdValue: prev?.usdValue ?? null,
        usdtBalance: prev?.usdtBalance ?? null,
        usdcBalance: prev?.usdcBalance ?? null,
        txCount: prev?.txCount ?? null,
        lastActiveMs: prev?.lastActiveMs ?? null,
        hyperliquid: prev?.hyperliquid ?? null,
        recentTxs: prev?.recentTxs ?? [],
        explorerUrl: addressExplorerUrl(item.chain, item.address),
        arkmUrl: arkmAddressUrl(item.address),
      });
      continue;
    }

    const prevAddr = prevState.addresses?.[item.addressKey] || null;
    const { chainData, hlData, fetchError } = fetchedByKey.get(item.addressKey) || {};

    const balance = chainData ? chainData.balance : prevAddr?.balance ?? null;
    const usdtBalance = chainData?.usdtBalance ?? prevAddr?.usdtBalance ?? null;
    const usdcBalance = chainData?.usdcBalance ?? prevAddr?.usdcBalance ?? null;

    let usdValue = null;
    if (hlData) {
      usdValue = Math.round(hlData.accountValue);
    } else if (balance !== null) {
      const nativePrice =
        item.chain === 'BTC' ? prices.BTC : item.chain === 'ETH' ? prices.ETH : prices.SOL;
      usdValue = Math.round(
        balance * nativePrice + Number(usdtBalance || 0) + Number(usdcBalance || 0)
      );
    }

    // Evaluate new events ONLY after baseline is initialized (Rule 4)
    if (!isBaselineRun && (chainData || hlData) && prevAddr?.updatedAt) {
      // 1) Check new transactions

      for (const tx of chainData?.recentTxs || []) {
        if (!tx.txid) continue;
        const dedupKey = eventKey(item,tx);
        if (seen[dedupKey]) continue;

        const candidate = evaluateEvent(item, tx, prices, lookup);
        if (candidate) {
          rawNewAlerts.push(candidate);
          seen[dedupKey] = new Date().toISOString();
        }
      }

      // 3) Check Hyperliquid position notional changes >= $5M or full close
      if (hlData && prevAddr.hyperliquid) {
        const prevNtl = Number(prevAddr.hyperliquid.totalNtlPos || 0);
        const currNtl = Number(hlData.totalNtlPos || 0);
        const deltaNtl = Math.abs(currNtl - prevNtl);
        const fullClosed = prevNtl >= 5_000_000 && currNtl < 100_000;

        if (deltaNtl >= 5_000_000 || fullClosed) {
          const fillHash = hlData.recentFills?.[0]?.hash || `hl-${Math.floor(Date.now() / 60000)}`;
          const dedupKey = `ETH:${fillHash}:${item.addressKey}`;
          if (!seen[dedupKey]) {
            const posDesc =
              hlData.positions.length > 0
                ? hlData.positions
                    .map((p) => `${p.coin} ${p.side} $${formatUsd(p.positionValue)} (${p.leverage})`)
                    .join(' / ')
                : '当前已全部平仓';
            const candidate = evaluateEvent(
              item,
              {
                direction: 'hl_position',
                amount: deltaNtl,
                asset: 'USD',
                usdValue: deltaNtl,
                txid: fillHash,
                timestampMs: hlData.lastFillTime || Date.now(),
                extraNote: `仓位概况：${posDesc}`,
              },
              prices,
              lookup
            );
            if (candidate) {
              rawNewAlerts.push(candidate);
              seen[dedupKey] = new Date().toISOString();
            }
          }
        }
      }
    }

    const record = {
      index: item.index,
      chain: item.chain,
      address: item.address,
      addressKey: item.addressKey,
      label_cn: item.label_cn,
      category: item.category,
      why_watch: item.why_watch,
      suggested_alert_threshold: item.suggested_alert_threshold,
      sources: item.sources,
      verified_onchain: item.verified_onchain,
      isHyperliquid: item.isHyperliquid,
      isStablecoinContract: item.isStablecoinContract,
      isBinanceNewCold: item.isBinanceNewCold,
      isInferred: item.isInferred,
      status: fetchError ? 'error' : 'ok',
      error: fetchError,
      provider: chainData?.provider || prevAddr?.provider || null,
      publicTag: chainData?.publicTag || prevAddr?.publicTag || '',
      isContract: chainData?.isContract ?? prevAddr?.isContract ?? false,
      balance,
      balanceAsset: item.chain,
      mempoolDelta: chainData?.mempoolDelta ?? 0,
      usdtBalance,
      usdcBalance,
      usdValue,
      balanceDeltaFromPrev:
        prevAddr && prevAddr.balance !== null && balance !== null
          ? Number((balance - prevAddr.balance).toFixed(6))
          : 0,
      txCount: chainData?.txCount ?? prevAddr?.txCount ?? null,
      lastTxid: chainData?.lastTxid ?? prevAddr?.lastTxid ?? null,
      lastActiveMs: chainData?.lastActiveMs ?? prevAddr?.lastActiveMs ?? null,
      recentTxs: (chainData?.recentTxs?.length ? chainData.recentTxs : prevAddr?.recentTxs ?? []).slice(0, 6),
      hyperliquid: hlData || prevAddr?.hyperliquid || null,
      explorerUrl: addressExplorerUrl(item.chain, item.address),
      arkmUrl: arkmAddressUrl(item.address),
    };

    if (item.addressKey === '0xa160cdab225685da1d56aa342ad8841c3b53f291') {
      try {
        record.poolWindow = await poolWindow(item.address,ethRpc);
      } catch (error) {
        record.status='error';
        record.error='Pool window: '+error.message;
        sourceHealth.eth.errors++;
      }
    }
    let band=prevAddr?.windowBand;
    if(record.poolWindow || chainData?.btcWindow) {
      const value=record.poolWindow?.netOutEth ?? chainData.btcWindow.net;
      const result=rollingAlert(item,value,band,prices,record.poolWindow?.endTime ?? startedAt);
      band=result.band;
      if(result.alert && prevAddr?.updatedAt && !isBaselineRun) rawNewAlerts.push(result.alert);
    }
    results.push(record);
    nextAddressesState[item.addressKey] = {
      windowBand:band,
      btcWindow:chainData?.btcWindow ?? prevAddr?.btcWindow,
      ethSince:chainData?.ethSince ?? prevAddr?.ethSince ?? prevAddr?.updatedAt,
      supplyHeight:chainData?.supplyHeight ?? prevAddr?.supplyHeight,
      balance: record.balance,
      usdtBalance: record.usdtBalance,
      usdcBalance: record.usdcBalance,
      usdValue: record.usdValue,
      txCount: record.txCount,
      lastTxid: record.lastTxid,
      ...(item.chain === 'BTC' && {btcConfirmedCursor: record.lastTxid}),
      lastActiveMs: record.lastActiveMs,
      provider: record.provider,
      publicTag: record.publicTag,
      isContract: record.isContract,
      recentTxs: record.recentTxs,
      hyperliquid: record.hyperliquid,
      updatedAt: chainData ? new Date().toISOString() : prevAddr?.updatedAt,
    };
  }

  // Optional: Scan latest BTC blocks for 2009-2010 P2PK early miner rewards
  let completeBlockScan = prevState.completeBlockScan ?? false;
  let completedHeight = prevState.lastScannedBlockHeight;
  let earlyMinerScan = readJsonSafe(SNAPSHOT_PATH, {})?.earlyMinerScan || {
    scannedBlocks: [],
    latestTipHeight: null,
    p2pkHits: [],
    minerNewAddresses: [],
    note: '启用 --scan-blocks 时逐块扫描 2009–2010 年 P2PK 区块奖励输入（不直接判定为中本聪）。',
  };

  const batches=(worker.batches || []).filter(b=>b.scannedBlocks.at(-1).height>(completedHeight ?? -1));
  if (batches.length || (SCAN_BLOCKS && ENABLED_CHAINS.has('BTC'))) {
    try {
      console.log('[BTC Scan] Scanning latest block(s) for P2PK / early miner inputs...');
      const previousHeight = prevState.completeBlockScan || completedHeight == null
        ? completedHeight : completedHeight - 1;
      if (batches.length) {
        earlyMinerScan={
          ...batches.at(-1),
          scannedBlocks:batches.flatMap(b=>b.scannedBlocks),
          minerNewAddresses:batches.flatMap(b=>b.minerNewAddresses),
          p2pkHits:batches.flatMap(b=>b.p2pkHits).map(h=>({...h,usdValue:Math.round(h.btcAmount*prices.BTC)}))
        };
      } else earlyMinerScan = await scanLatestBtcBlocks(previousHeight, prices);
      completedHeight = earlyMinerScan.scannedBlocks.at(-1)?.height ?? previousHeight;
      completeBlockScan = true;
      const totalP2pkBtc = earlyMinerScan.p2pkHits.reduce((s, h) => s + h.btcAmount, 0);
      if (!isBaselineRun && totalP2pkBtc >= 100) {
        const topHit = earlyMinerScan.p2pkHits[0];
        const dedupKey = `BTC:p2pk-block-${topHit.blockHeight}`;
        if (!seen[dedupKey]) {
          rawNewAlerts.push({
            id: dedupKey,
            level: '🟡 中',
            severity: 'medium',
            chain: 'BTC',
            address: topHit.outputAddresses[0] || '',
            addressKey: dedupKey,
            label_cn: '2009–2010 年区块奖励（P2PK 输入汇总）',
            category: '早期矿工/休眠',
            isInferred: false,
            direction: 'dormant_scan',
            amount: totalP2pkBtc,
            asset: 'BTC',
            usdValue: Math.round(totalP2pkBtc * prices.BTC),
            counterparty: topHit.outputAddresses.map(shortAddr).join('、') || '新地址',
            why_watch: '2009–2010 年 P2PK 区块奖励发生大额移动（注：P2PK 输入不等于中本聪，需结合区块高度与去向核验）。',
            txid: topHit.txid,
            confirmed: true,
            explorerLink: topHit.explorerLink,
            arkmLink: topHit.outputAddresses[0] ? arkmAddressUrl(topHit.outputAddresses[0]) : '',
            headline: `区块 #${topHit.blockHeight} 检测到 2009–2010 年 P2PK 区块奖励合计移动 ${formatNumber(totalP2pkBtc, 2)} BTC`,
            message: [
              `【🟡 中】区块 #${topHit.blockHeight} 检测到 2009–2010 年 P2PK 区块奖励合计移动 ${formatNumber(totalP2pkBtc, 2)} BTC`,
              `时间：${formatUtc8()}（UTC+8）`,
              `链：BTC`,
              `地址标签：2009–2010 年区块奖励（P2PK 输入）`,
              `金额：${formatNumber(totalP2pkBtc, 2)} BTC（≈ $${formatUsd(totalP2pkBtc * prices.BTC)}）`,
              `去向/来源：${topHit.outputAddresses.map(shortAddr).join('、') || '未知新地址'}`,
              `为什么重要：近期早期矿工地址苏醒频繁；P2PK 输入不等于中本聪，已将输出地址加入临时观察表跟踪是否流入交易所。`,
              `链上查看：${topHit.explorerLink}`,
            ].join('\n'),
            timestamp: new Date().toISOString(),
            timestampUtc8: formatUtc8(),
          });
          seen[dedupKey] = new Date().toISOString();
        }
      }
    } catch (err) {
      console.warn('[BTC Scan] Block scan failed:', err.message);
    }
  }

  // Finalize source health & Section 6.8 (3 consecutive failures -> alert once per 6h)
  sourceHealth.btc.ok = sourceHealth.btc.errors === 0;
  sourceHealth.eth.ok = sourceHealth.eth.errors === 0;
  sourceHealth.hyperliquid.ok = sourceHealth.hyperliquid.errors === 0;
  sourceHealth.sol.ok = sourceHealth.sol.errors === 0;

  if (!btcItems.length) sourceHealth.btc={...readJsonSafe(SNAPSHOT_PATH,{}).sourceHealth?.btc,cached:true};
  const nextSourceFailures = { ...(prevState.sourceFailures || {}) };
  const nextSourceAlertedAt = { ...(prevState.sourceAlertedAt || {}) };

  for (const [src, info] of Object.entries(sourceHealth)) {
    if(src==='btc' && !btcItems.length) continue;
    if (!info.ok) {
      nextSourceFailures[src] = (nextSourceFailures[src] || 0) + 1;
      const lastAlerted = nextSourceAlertedAt[src] || 0;
      if (nextSourceFailures[src] >= 3 && Date.now() - lastAlerted >= 6 * 3600 * 1000) {
        const delivery = await pushMessage(
          `【🟡 中】数据源故障告警：${src}（${info.provider}）已连续失败 ${nextSourceFailures[src]} 次\n时间：${formatUtc8()}（UTC+8）`
        );
        if (delivery.sent) nextSourceAlertedAt[src] = Date.now();
      }
    } else {
      nextSourceFailures[src] = 0;
    }
  }

  // Consolidate new alerts (Section 6.2 & 6.3)
  const prior = prevState.mergeBuffer || [];
  const consolidatedNewAlerts = consolidateAlerts(rawNewAlerts);
  const merged = consolidateAlerts([...rawNewAlerts,...prior]);
  const replaced = new Set(consolidateAlerts(prior).map(a=>a.id));
  const allAlerts = [...merged,...existingAlerts.filter(a=>!replaced.has(a.id))]
    .sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)).slice(0,500);
  // Keep all members of an active group, even when its earliest member ages out.
  const mergeBuffer=[...rawNewAlerts,...prior].filter(a=>merged.some(m=>
    Date.parse(m.timestamp)>=startedAt-1800000 && (a.id===m.id ||
      (a.txid && a.txid===m.txid) || (a.addressKey===m.addressKey && a.asset===m.asset &&
       a.direction===m.direction && Math.abs(Date.parse(a.timestamp)-Date.parse(m.timestamp))<=1800000))));
  // Existing groups update the dashboard, but only fresh events enter delivery.
  const delivery = await deliver(consolidatedNewAlerts,prevState.pendingDeliveries);
  console.log('[Alerts] sent',delivery.sent,'retry',delivery.retry.length);

  // Compute summary metrics for Dashboard
  const binanceNewWallets = results.filter((r) => r.isBinanceNewCold);
  const binanceNewTotalBtc = binanceNewWallets.reduce((s, r) => s + Number(r.balance || 0), 0);
  const govHackerWallets = results.filter(
    (r) => r.category === '政府/执法' || r.category === '黑客/被盗' || r.category === '早期矿工/休眠'
  );
  const hyperliquidWallets = results.filter((r) => r.isHyperliquid);
  const totalTrackedUsd = results.reduce((s, r) => s + Number(r.usdValue || 0), 0);

  const snapshot = {
    meta: {
      updatedAt: new Date().toISOString(),
      updatedAtUtc8: formatUtc8(),
      durationMs: Date.now() - startedAt,
      isBaselineRun,
      totalAddresses: results.length,
      countsByChain: {
        BTC: results.filter((r) => r.chain === 'BTC').length,
        ETH: results.filter((r) => r.chain === 'ETH').length,
        SOL: results.filter((r) => r.chain === 'SOL').length,
      },
      healthyAddresses: results.filter((r) => r.status === 'ok').length,
      errorAddresses: results.filter((r) => r.status === 'error').length,
      totalTrackedUsd: Math.round(totalTrackedUsd),
      newAlertsInRun: consolidatedNewAlerts.length,
    },
    prices,
    sourceHealth,
    highlights: {
      binanceNewCold: {
        count: binanceNewWallets.length,
        totalBtc: Number(binanceNewTotalBtc.toFixed(4)),
        totalUsd: Math.round(binanceNewTotalBtc * prices.BTC),
        anyOutflowDetected: binanceNewWallets.some((w) => Number(w.balanceDeltaFromPrev || 0) < -0.0001),
        note: '推断：8个12/6新建bc1q冷钱包（无币安官方逐地址声明）',
      },
      highRiskCount: govHackerWallets.length,
      hyperliquidCount: hyperliquidWallets.length,
      hyperliquidTotalEquityUsd: Math.round(
        hyperliquidWallets.reduce((s, w) => s + Number(w.hyperliquid?.accountValue || 0), 0)
      ),
      hyperliquidTotalNotionalUsd: Math.round(
        hyperliquidWallets.reduce((s, w) => s + Number(w.hyperliquid?.totalNtlPos || 0), 0)
      ),
    },
    earlyMinerScan,
    addresses: results,
    recentAlerts: allAlerts.slice(0, 50),
  };

  writeJson(SNAPSHOT_PATH, snapshot);
  writeJson(ALERTS_PATH, allAlerts);
  writeJson(SEEN_PATH, seen);
  writeJson(STATE_PATH, {
    initialized: true,
    separateConfirmations:true,
    lastSummary:sendSummary ? today : prevState.lastSummary,
    pendingDeliveries:delivery.retry,
    mergeBuffer,
    lastRunAt: new Date().toISOString(),
    lastBtcRun:btcItems.length ? new Date(startedAt).toISOString() : prevState.lastBtcRun,
    lastScannedBlockHeight: completedHeight,
    completeBlockScan,
    sourceFailures: nextSourceFailures,
    sourceAlertedAt: nextSourceAlertedAt,
    addresses: nextAddressesState,
  });

  // Optional Section 6.7 daily summary at 20:00 UTC+8
  if (sendSummary) {
    const todayPrefix = today;
    const todayAlerts = allAlerts.filter((a) => (a.timestampUtc8 || '').startsWith(todayPrefix));
    const maxAlert = todayAlerts.reduce(
      (best, cur) => (!best || (cur.usdValue || 0) > (best.usdValue || 0) ? cur : best),
      null
    );
    const summaryText =
      todayAlerts.length === 0
        ? `【🟢 每日盯链摘要 ${todayPrefix} 20:00 UTC+8】今日无异常异动（53地址健康：${snapshot.meta.healthyAddresses}/${snapshot.meta.totalAddresses}；币安新冷钱包1–8合计 ${formatNumber(binanceNewTotalBtc, 2)} BTC）。`
        : [
            `【📊 每日盯链摘要 ${todayPrefix} 20:00 UTC+8】`,
            `今日触发事件：${todayAlerts.length} 条`,
            `最大单笔：${maxAlert.headline}（≈ $${formatUsd(maxAlert.usdValue)}）`,
            `币安新冷钱包1–8（推断）合计：${formatNumber(binanceNewTotalBtc, 2)} BTC`,
            `清单健康检查：${snapshot.meta.healthyAddresses}/${snapshot.meta.totalAddresses} 正常`,
          ].join('\n');
    const summary=await pushMessage(summaryText);
    if(summary.failed.length) {
      const saved=readJsonSafe(STATE_PATH,{});
      saved.pendingDeliveries.push({id:'daily:'+todayPrefix,message:summaryText,failed:summary.failed});
      writeJson(STATE_PATH,saved);
    }
    console.log('[Daily Summary]\n' + summaryText);
  }

  console.log(
    `[Monitor] Done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s. Healthy: ${snapshot.meta.healthyAddresses}/${snapshot.meta.totalAddresses}. Baseline: ${isBaselineRun}.`
  );
}

main().catch((err) => {
  console.error('[Monitor] Fatal error:', err);
  process.exit(1);
});

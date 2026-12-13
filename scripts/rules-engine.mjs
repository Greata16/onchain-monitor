/**
 * Alert rules, precision helpers, counterparty matching, deduplication,
 * and Section-8 Chinese alert formatter strictly following
 * rules/onchain-monitoring-rules.md.
 */

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const USDT_CONTRACT = '0xdac17f958d2ee523a2206206994597c13d831ec7';
export const USDC_CONTRACT = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

export const EXCHANGE_KEYWORDS = [
  'exchange',
  'binance',
  'okx',
  'okex',
  'coinbase',
  'kraken',
  'bitfinex',
  'robinhood',
  'upbit',
  'gemini',
  'gate.io',
  'bitmex',
  'crypto.com',
  'bybit',
  'kucoin',
  'htx',
  'huobi',
  'bitstamp',
  'wintermute',
  'falconx',
  'galaxy',
  'cumberland',
  'jump',
  'gsr',
  'amber',
  'ceffu',
];

export function formatUtc8(dateInput = Date.now()) {
  const d = new Date(dateInput);
  const utc8 = new Date(d.getTime() + 8 * 3600 * 1000);
  const yyyy = utc8.getUTCFullYear();
  const mm = String(utc8.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc8.getUTCDate()).padStart(2, '0');
  const hh = String(utc8.getUTCHours()).padStart(2, '0');
  const min = String(utc8.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function shortAddr(addr) {
  if (!addr || addr.length <= 12) return addr || '';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatNumber(num, maxDecimals = 2) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '0';
  return Number(num).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function formatUsd(usd) {
  if (usd === null || usd === undefined || Number.isNaN(Number(usd))) return '0';
  const abs = Math.abs(usd);
  if (abs >= 1e9) return `${(usd / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(usd / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${Math.round(usd).toLocaleString('en-US')}`;
  return usd.toFixed(2);
}

export function txExplorerUrl(chain, txid) {
  if (!txid) return '';
  if (chain === 'BTC') return `https://mempool.space/tx/${txid}`;
  if (chain === 'ETH') return `https://etherscan.io/tx/${txid}`;
  if (chain === 'SOL') return `https://solscan.io/tx/${txid}`;
  if (chain === 'HYPERLIQUID') return `https://app.hyperliquid.xyz/explorer/tx/${txid}`;
  return '';
}

export function addressExplorerUrl(chain, addr) {
  if (chain === 'BTC') return `https://mempool.space/address/${addr}`;
  if (chain === 'ETH') return `https://etherscan.io/address/${addr}`;
  if (chain === 'SOL') return `https://solscan.io/account/${addr}`;
  return '';
}

export function arkmAddressUrl(addr) {
  return `https://arkm.com/explorer/address/${addr}`;
}

export function buildWatchlistLookup(watchlist) {
  const byKey = new Map();
  const exchangeKeys = new Set();
  const binanceKeys = new Set();

  for (const item of watchlist) {
    byKey.set(item.addressKey, item);
    const lowerLabel = item.label_cn.toLowerCase();
    if (
      item.category === '交易所冷钱包' ||
      item.category === 'Binance新冷钱包' ||
      lowerLabel.includes('binance') ||
      lowerLabel.includes('币安') ||
      lowerLabel.includes('ceffu')
    ) {
      exchangeKeys.add(item.addressKey);
    }
    if (
      item.category === 'Binance新冷钱包' ||
      lowerLabel.includes('binance') ||
      lowerLabel.includes('币安') ||
      lowerLabel.includes('ceffu')
    ) {
      binanceKeys.add(item.addressKey);
    }
  }

  return { byKey, exchangeKeys, binanceKeys };
}

// Solana destination attribution only. Source: https://raw.githubusercontent.com/DefiLlama/DefiLlama-Adapters/c46f7136800f88ae18590806680865ee4c93563d/projects/kucoin/index.js
const kucoinSolOwners = new Set([
  "BmFdpraQhkiDQE6SnfG5omcA1VwzqfXrwtNYBwWTymy6",
  "EkUy8BB574iEVAQE9dywEiMhp9f2mFBuFu6TBKAkQxFY",
  "HVh6wHNBAsG3pq1Bj5oCzRjoWKVogEDHwUHkRz3ekFgt",
  "3VRJ7acLUS9RYLLgRMenM6BqBVVQpY7xFXa7jKDdYw6M",
  "EEnu7YoRDnZ1EHHggnnQoFk7fUjNQrXQw33vgFWwMJn",
  "57vSaRTqN9iXaemgh4AoDsZ63mcaoshfMK8NP3Z5QNbs",
  "EfwJn8cXCYhcGrsavxWSDbUFHPrCK9gvdCr6AVywFBPg",
  "DBmae92YTQKLsNzXcPscxiwPqMcz9stQr2prB5ZCAHPd",
  "FZ1t8TZtx7VSCQdBsxvFJiezj9paUBF6Ub7RKA2eTGyE",
  "GL8T72PKygWaYrLKtSteN9UUvYYnuC8azNDunk4eaqqQ",
  "6BhBoBB47wSGjK5uzcGWNcTf2oNRPQNuv6GVdkNyj9PB",
  "7gQ1CfjdysJkSEVSDXNjJHnzrqvP2zQYQDJHJP67o1bb",
  "AGVhmrhDi3RKLu9nxnRqp3CUpaG3SVeYXWkWcygHAk8N",
  "CAxKWUpSbsNsWu2gEFjed64jrNxiNYfRMVEMahshHotb",
  "FPRFLszBJFHCThF2yWvkGkfvtwyFPRGX9MFHnDGP6UYp"
]);

export function classifyCounterparty(chain, addr, labelFromApi, lookup) {
  if (!addr) return { label: '未知新地址', isExchange: false, isBinance: false };
  const key = chain === 'ETH' ? addr.toLowerCase() : addr;
  if (chain === 'SOL' && kucoinSolOwners.has(addr)) return { label: 'KuCoin（DefiLlama 标注）', isExchange: true, isBinance: false };
  const known = lookup.byKey.get(key);
  if (known) {
    return {
      label: known.label_cn,
      isExchange: lookup.exchangeKeys.has(key),
      isBinance: lookup.binanceKeys.has(key),
    };
  }
  const tag = (labelFromApi || '').trim();
  const tagLower = tag.toLowerCase();
  const isExchange = EXCHANGE_KEYWORDS.some((kw) => tagLower.includes(kw));
  const isBinance = tagLower.includes('binance') || tagLower.includes('ceffu');
  return {
    label: tag || `未知地址（${shortAddr(addr)}）`,
    isExchange,
    isBinance,
  };
}

/**
 * Evaluate a single address event against Section 3 & Section 6 rules.
 * Returns null if below threshold / ignored, or an alert candidate object.
 */
export function eventKey(item, event) {
  const pending = item.chain === 'BTC' && event.confirmed === false;
  return [item.chain,event.txid,item.addressKey].join(':') + (pending ? ':pending' : '');
}

export function evaluateEvent(item, event, prices, lookup) {
  const {
    direction, // 'out' | 'in' | 'mint' | 'burn' | 'hl_position' | 'dormant_scan'
    amount,
    asset,
    txid,
    timestampMs,
    confirmed = true,
    counterpartyAddr = '',
    counterpartyTag = '',
    summaryOverride = '',
    extraNote = '',
  } = event;

  if (item.chain === 'ETH' && !confirmed) return null;
  if (!(amount > 0) || !Number.isFinite(amount)) return null;
  const assetPrice =
    asset === 'BTC'
      ? prices.BTC
      : asset === 'ETH' || asset === 'stETH'
      ? prices.ETH
      : asset === 'SOL'
      ? prices.SOL
      : asset === 'USDT' || asset === 'USDC' || asset === 'USD'
      ? 1
      : 0;
  const usdValue = event.usdValue ?? amount * assetPrice;

  const cp = classifyCounterparty(item.chain, counterpartyAddr, counterpartyTag, lookup);

  // Rule 6.6: BTC 0-conf guard
  if (item.chain === 'BTC' && !confirmed) {
    if (amount < 1000) return null;
  }

  let level = null; // '🔴 高' | '🟡 中' | '🟢 信息'
  let headline = summaryOverride;

  const addrLower = item.address.toLowerCase();

  // 1. Binance New Cold Wallets 1–8 (BTC)
  if (item.category === 'Binance新冷钱包') {
    if (direction === 'out') {
      if (cp.isBinance) {
        // Section 6.5: internal Binance rebalance -> downgrade to 🟢 信息
        level = '🟢 信息';
        headline = `${item.label_cn} 内部调仓转出 ${formatNumber(amount, 2)} BTC`;
      } else {
        level = '🔴 高';
        headline = `${item.label_cn} 首次对外转出 ${formatNumber(amount, 2)} BTC`;
      }
    } else if (direction === 'in' && !cp.isBinance) {
      level = '🔴 高';
      headline = `${item.label_cn} 收到非币安来源入金 ${formatNumber(amount, 2)} BTC`;
    }
  }
  // 2. Old Binance Cold Wallet 34xp4v...
  else if (item.address === '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo') {
    if (amount > 0) {
      level = '🟡 中';
      headline = `币安旧冷钱包 34xp4v… ${direction === 'out' ? '转出' : '收到入金'} ${formatNumber(amount, 4)} BTC`;
    }
  }
  // 3. Government / Law Enforcement
  else if (item.category === '政府/执法') {
    if (direction === 'out' && amount > 0) {
      level = '🔴 高';
      headline = `政府/执法钱包 ${item.label_cn} 转出 ${formatNumber(amount, 4)} ${asset}`;
    } else if (direction === 'in' && amount > 0) {
      level = '🟢 信息';
      headline = `政府/执法钱包 ${item.label_cn} 收到入金 ${formatNumber(amount, 4)} ${asset}`;
    }
  }
  // 4. Mt.Gox Hack (1Feex...)
  else if (item.address === '1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF') {
    if (direction === 'out' && amount > 0) {
      level = '🔴 高';
      headline = `Mt.Gox 被盗币地址 1Feex… 发生历史级转出 ${formatNumber(amount, 4)} BTC`;
    }
  }
  // 5. Dormant / Early Miner (>5yr)
  else if (item.category === '早期矿工/休眠') {
    if (direction === 'out' && amount > 0) {
      level = '🔴 高';
      headline = `2010年沉睡地址 ${item.label_cn} 苏醒转出 ${formatNumber(amount, 4)} BTC`;
    }
  }
  // 6. Hacker / Stolen (Tornado Cash & UXLINK Hyperliquid)
  else if (item.category === '黑客/被盗') {
    if (item.isHyperliquid) {
      if (direction === 'hl_position' && usdValue >= 5_000_000) {
        level = '🔴 高';
        headline = `${item.label_cn} Hyperliquid 仓位大幅变动（≈ $${formatUsd(usdValue)}）`;
      } else if (direction === 'out' && amount > 0) {
        level = '🔴 高';
        headline = `${item.label_cn} 发生提现/转出 ${formatNumber(amount, 4)} ${asset}`;
      }
    } else if (addrLower === '0xa160cdab225685da1d56aa342ad8841c3b53f291') {
      if (asset === 'ETH' && direction === 'out' && amount >= 5000) {
        level = '🔴 高';
        headline = `Tornado Cash 100 ETH 池大额流出 ${formatNumber(amount, 0)} ETH`;
      }
    } else if (direction === 'out' && amount > 0) {
      level = '🔴 高';
      headline = `黑客关联钱包 ${item.label_cn} 转出 ${formatNumber(amount, 4)} ${asset}`;
    }
  }
  // 7. Stablecoin Contracts & Custody
  else if (item.category === '稳定币/托管') {
    if (item.isStablecoinContract) {
      if ((direction === 'mint' || direction === 'burn') && amount >= 100_000_000) {
        level = '🟡 中';
        headline = `${asset} 合约单笔${direction === 'mint' ? '增发' : '销毁'} ${formatNumber(amount / 1e8, 2)} 亿 ${asset}`;
      }
    } else if (item.chain === 'BTC' && amount >= 200) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 2)} BTC`;
    } else if (asset === 'ETH' && amount >= 3000) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 2)} ETH`;
    } else if ((asset === 'USDT' || asset === 'USDC') && amount >= 100_000_000) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount / 1e8, 2)} 亿 ${asset}`;
    }
  }
  // 8. Exchange Cold/Hot Wallets
  else if (item.category === '交易所冷钱包') {
    if (item.chain === 'BTC') {
      const specialAnyOut = item.address === '1CY7fykRLWXeSbKB885Kr4KjQxmDdvW923';
      const minBtc =
        item.address === '3LYJfcfHPXYJreMsASk2jkn69LWEYKzexb'
          ? 100
          : item.suggested_alert_threshold.includes('500')
          ? 500
          : item.suggested_alert_threshold.includes('300')
          ? 300
          : item.suggested_alert_threshold.includes('200')
          ? 200
          : 100;

      if (specialAnyOut && direction === 'out' && amount > 0) {
        level = '🟡 中';
        headline = `${item.label_cn}（只进不出）出现转出 ${formatNumber(amount, 2)} BTC`;
      } else if (amount >= minBtc && (!item.suggested_alert_threshold.includes('任意转出') || direction === 'out')) {
        level = amount >= 5000 ? '🔴 高' : '🟡 中';
        headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 2)} BTC`;
      }
    } else if (item.chain === 'ETH') {
      if (asset === 'ETH' && amount >= 5000) {
        level = '🟡 中';
        headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 0)} ETH`;
      } else if ((asset === 'USDT' || asset === 'USDC') && amount >= 10_000_000) {
        const minStable = item.suggested_alert_threshold.includes('5,000万') ? 50_000_000 : item.suggested_alert_threshold.includes('2,000万') ? 20_000_000 : 10_000_000;
        if (amount >= minStable) {
          level = '🟡 中';
          headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount / 1e6, 1)}M ${asset}`;
        }
      }
    }
  }
  // 9. Whales / Smart Money
  else if (item.category === '巨鲸/聪明钱') {
    if (item.isHyperliquid && direction === 'hl_position' && usdValue >= 5_000_000) {
      level = '🟡 中';
      headline = `${item.label_cn} Hyperliquid 仓位变动（≈ $${formatUsd(usdValue)}）`;
    } else if (item.address === '1Ay8vMC7R1UbyCCZRVULMV7iQpHSAbguJP' && direction === 'out' && amount >= 500) {
      level = '🟡 中';
      headline = `Mr.100 神秘巨鲸转出 ${formatNumber(amount, 2)} BTC`;
    } else if (item.address === '1JaLcWmap1HnLMTpwWkG1f7Qg1RsQipf5Q' && direction === 'out' && cp.isExchange && amount >= 10) {
      level = '🟡 中';
      headline = `7年前买入BTC巨鲸转出 ${formatNumber(amount, 2)} BTC`;
    } else if (addrLower === '0x220866b1a2219f40e72f5c628b65d54268ca3a9d' && direction === 'out' && amount >= 500) {
      level = '🟡 中';
      headline = `Vitalik 相关多签 Vb 3 转出 ${formatNumber(amount, 2)} ETH`;
    } else if (item.chain === 'ETH' && (asset === 'ETH' || asset === 'stETH') && amount >= 1000) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 2)} ${asset}`;
    } else if (item.chain === 'ETH' && (asset === 'USDT' || asset === 'USDC') && amount >= 2_000_000) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} $${formatUsd(amount)} ${asset}`;
    } else if (item.chain === 'SOL' && direction === 'out' && cp.isExchange && amount >= 50_000) {
      level = '🟡 中';
      headline = `${item.label_cn} ${direction === 'out' ? '转出' : '转入'} ${formatNumber(amount, 0)} SOL`;
    }
  }

  if (!level) return null;

  if (item.chain === 'BTC' && !confirmed) {
    if (level === '🔴 高') level = '🟡 中';
    headline = `【待确认/0-conf】${headline}`;
  }

  const dedupKey = eventKey(item, event);
  const sourceNote = item.sources[0] || '清单公开来源';
  const inferredText = item.isInferred ? '推断（无官方逐地址声明）' : '第三方公共标签/公开报道';

  const explorerLink =
    txExplorerUrl(item.isHyperliquid && direction === 'hl_position' ? 'HYPERLIQUID' : item.chain, txid) ||
    addressExplorerUrl(item.chain, item.address);

  const message = [
    `【${level}】${headline}`,
    `时间：${formatUtc8(timestampMs || Date.now())}（UTC+8）`,
    `链：${item.chain}${item.isHyperliquid && direction === 'hl_position' ? ' / Hyperliquid' : ''}`,
    `地址标签：${item.label_cn}（${shortAddr(item.address)}）`,
    `金额：${formatNumber(amount, asset === 'BTC' || asset === 'ETH' ? 4 : 2)} ${asset}（≈ $${formatUsd(usdValue)}）`,
    `去向/来源：${cp.label}`,
    `为什么重要：${item.why_watch}`,
    `链上查看：${explorerLink}`,
    `Arkham：${arkmAddressUrl(item.address)}`,
    `（备注：标签来自 ${sourceNote}，${inferredText}${extraNote ? `；${extraNote}` : ''}）`,
  ].join('\n');

  return {
    id: dedupKey,
    level,
    severity: level.includes('高') ? 'high' : level.includes('中') ? 'medium' : 'info',
    chain: item.chain,
    address: item.address,
    addressKey: item.addressKey,
    label_cn: item.label_cn,
    category: item.category,
    isInferred: item.isInferred,
    direction,
    amount,
    asset,
    usdValue: Math.round(usdValue),
    counterparty: cp.label,
    counterpartyAddr,
    why_watch: item.why_watch,
    txid,
    confirmed,
    explorerLink,
    arkmLink: arkmAddressUrl(item.address),
    headline,
    message,
    timestamp: new Date(timestampMs || Date.now()).toISOString(),
    timestampUtc8: formatUtc8(timestampMs || Date.now()),
  };
}

/**
 * Section 6.2 & 6.3:
 * 1) Merge alerts sharing the exact same txid across multiple monitored addresses.
 * 2) Merge alerts for the same address + asset + direction within 30 minutes.
 */
export function consolidateAlerts(alerts) {
  if (!alerts.length) return [];

  // Step 1: merge same chain+txid (multi-address hit)
  const byTx = new Map();
  for (const a of alerts) {
    const txKey = a.txid ? `${a.chain}:${a.txid}:${a.confirmed!==false}` : a.id;
    if (!byTx.has(txKey)) {
      byTx.set(txKey, { ...a, relatedAddresses: [{ address: a.address, label_cn: a.label_cn }] });
    } else {
      const existing = byTx.get(txKey);
      existing.relatedAddresses.push({ address: a.address, label_cn: a.label_cn });
      const rank = { high: 3, medium: 2, info: 1 };
      if (rank[a.severity] > rank[existing.severity]) {
        Object.assign(existing, a, {relatedAddresses:existing.relatedAddresses});
      }
      const names = existing.relatedAddresses.map((r) => `${r.label_cn}(${shortAddr(r.address)})`).join('、');
      existing.headline = `${existing.headline}（涉及 ${existing.relatedAddresses.length} 个监控地址）`;
      existing.message = existing.message.replace(
        /^地址标签：.*$/m,
        `地址标签：${names}`
      );
    }
  }

  // Step 2: merge same address + asset + direction within 30 minutes
  const list = [...byTx.values()].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  const merged = [];
  for (const item of list) {
    const t = new Date(item.timestamp).getTime();
    const match = merged.find(
      (m) =>
        ['in','out','mint','burn'].includes(item.direction) &&
        m.confirmed === item.confirmed &&
        m.chain === item.chain &&
        m.addressKey === item.addressKey &&
        m.asset === item.asset &&
        m.direction === item.direction &&
        Math.abs(new Date(m.timestamp).getTime() - t) <= 30 * 60 * 1000
    );
    if (!match) {
      merged.push({ ...item, mergedCount: 1, largestAmount: item.amount });
    } else {
      const rank = {high:3,medium:2,info:1};
      if (rank[item.severity] > rank[match.severity]) {
        match.severity=item.severity;
        match.level=item.level;
        match.message=item.message;
      }
      match.mergedCount = (match.mergedCount || 1) + 1;
      match.amount += item.amount;
      match.usdValue += item.usdValue;
      if (item.amount > match.largestAmount) {
        match.largestAmount = item.amount;
        match.txid = item.txid;
        match.explorerLink = item.explorerLink;
      }
      match.headline = `${match.confirmed===false?'【待确认】':''}${match.label_cn} 30分钟内共 ${match.mergedCount} 笔${({out:'转出',in:'转入',mint:'增发',burn:'销毁'})[match.direction]}合计 ${formatNumber(match.amount, 2)} ${match.asset}`;
      match.message = [`【${match.level}】${match.headline}`,
        `金额：${formatNumber(match.amount, 4)} ${match.asset}（≈ $${formatUsd(match.usdValue)}）`,
        `最大单笔：${formatNumber(match.largestAmount, 4)} ${match.asset}`,
        `链上查看：${match.explorerLink}`].join('\n') + '\n' +
        (match.message || '').split('\n').filter(line => /^(时间|链|地址标签|为什么重要|Arkham|（备注)/.test(line)).join('\n');
    }
  }

  return merged;
}

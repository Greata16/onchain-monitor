/**
 * ONCHAIN // TERMINAL (Bloomberg Quant Black-Gold Edition)
 * Loads ./data/snapshot.json & ./data/alerts.json
 * Features: Live UTC+8 clock, keyboard hotkeys (1-4, /, R), Hyperliquid Risk Radar,
 * Recent On-Chain Activity Tape, and live single-address browser ping.
 */

const state = {
  snapshot: null,
  alerts: [],
  activeTab: 'overview',
  alertSev: 'all',
  chainFilter: 'ALL',
  catFilter: 'ALL',
  searchQuery: '',
  sortBy: 'index',
  expandedKeys: new Set(),
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortAddr(addr) {
  if (!addr || addr.length <= 12) return addr || '';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function fmtNum(val, decimals = 2) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '--';
  return Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function fmtUsd(val, signed = false) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '--';
  const n = Number(val);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : signed && n > 0 ? '+' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtTimeUtc8(ms) {
  if (!ms) return '--';
  const d = new Date(Number(ms) + 8 * 3600 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function updateClock() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const el = $('#liveClock');
  if (el) el.textContent = `${hh}:${mm}:${ss} UTC+8`;
}

function catTagClass(cat) {
  if (cat === 'Binance新冷钱包') return 'tag-amber';
  if (cat === '政府/执法' || cat === '黑客/被盗') return 'tag-red';
  if (cat === '早期矿工/休眠') return 'tag-amber';
  if (cat === '巨鲸/聪明钱') return 'tag-green';
  if (cat === '稳定币/托管') return 'tag-cyan';
  return 'tag-dim';
}

function txUrl(chain, txid) {
  if (!txid) return '#';
  if (chain === 'BTC') return `https://mempool.space/tx/${txid}`;
  if (chain === 'ETH') return `https://etherscan.io/tx/${txid}`;
  if (chain === 'SOL') return `https://solscan.io/tx/${txid}`;
  return '#';
}

function coinSpotPrice(coin) {
  const p = state.snapshot?.prices || {};
  if (coin === 'BTC') return p.BTC || 0;
  if (coin === 'ETH') return p.ETH || 0;
  if (coin === 'SOL') return p.SOL || 0;
  return 0;
}

function liqDistancePct(pos) {
  if (!pos.liquidationPx) return null;
  const spot = coinSpotPrice(pos.coin) || pos.entryPx;
  if (!spot) return null;
  if (pos.side === 'LONG') {
    return ((spot - pos.liquidationPx) / spot) * 100;
  }
  return ((pos.liquidationPx - spot) / spot) * 100;
}

// ---------- Load Data ----------
async function loadData(bustCache = false) {
  const qs = bustCache ? `?t=${Date.now()}` : '';
  try {
    const [snapRes, alertsRes] = await Promise.all([
      fetch(`./data/snapshot.json${qs}`),
      fetch(`./data/alerts.json${qs}`).catch(() => null),
    ]);
    if (!snapRes.ok) throw new Error(`snapshot.json HTTP ${snapRes.status}`);
    state.snapshot = await snapRes.json();
    state.alerts = alertsRes && alertsRes.ok ? await alertsRes.json() : state.snapshot.recentAlerts || [];
    renderAll();
    if (bustCache) showToast('SNAPSHOT RELOADED');
  } catch (err) {
    console.error(err);
    $('#alertFeed').innerHTML = `
      <div class="empty-box">
        <strong>NO SNAPSHOT FOUND (data/snapshot.json)</strong>
        请先运行 <code>npm run monitor</code> 或等待 GitHub Actions 完成首次抓取。(${escapeHtml(err.message)})
      </div>
    `;
  }
}

// ---------- Render All ----------
function renderAll() {
  if (!state.snapshot) return;
  renderTapeAndKpis();
  renderAlertFeed();
  renderRecentActivityTape();
  renderHlRadar();
  renderBinanceMiniMatrix();
  renderEarlyMinerPanel();
  renderWatchlistTable();
  renderHyperliquidDesk();
}

function renderTapeAndKpis() {
  const { meta, prices, sourceHealth, highlights, addresses } = state.snapshot;

  $('#priceBtc').textContent = prices?.BTC ? `$${fmtNum(prices.BTC, 0)}` : '--';
  $('#priceEth').textContent = prices?.ETH ? `$${fmtNum(prices.ETH, 0)}` : '--';
  $('#priceSol').textContent = prices?.SOL ? `$${fmtNum(prices.SOL, 2)}` : '--';
  $('#totalUsd').textContent = fmtUsd(meta.totalTrackedUsd);
  $('#updatedAt').textContent = `${meta.updatedAtUtc8}`;

  const healthEntries = [
    ['MEMPOOL', sourceHealth.btc],
    ['BLOCKSCOUT', sourceHealth.eth],
    ['HYPERLIQUID', sourceHealth.hyperliquid],
    ['SOL-RPC', sourceHealth.sol],
  ];
  $('#sourceHealth').innerHTML = healthEntries
    .map(([label, info]) => {
      const ok = info?.ok !== false;
      return `<span class="src-led ${ok ? 'ok' : 'err'}" title="${escapeHtml(info?.provider || '')}"><i class="led"></i>${label}</span>`;
    })
    .join('');

  // KPI 1: Binance New Cold 1-8
  const bn = highlights.binanceNewCold;
  $('#binanceNewBtc').textContent = `${fmtNum(bn.totalBtc, 2)} BTC`;
  $('#binanceNewUsd').textContent = `≈ ${fmtUsd(bn.totalUsd)}`;
  const bnStatus = $('#binanceNewStatus');
  if (bn.anyOutflowDetected) {
    bnStatus.textContent = 'OUTFLOW ALERT';
    bnStatus.className = 'tag tag-red';
  } else {
    bnStatus.textContent = '0 OUTFLOW';
    bnStatus.className = 'tag tag-green';
  }
  const bnWallets = addresses.filter((a) => a.isBinanceNewCold);
  $('#binanceLedStrip').innerHTML = bnWallets
    .map((w) => {
      const isAlert = Number(w.balanceDeltaFromPrev || 0) < -0.0001;
      return `<span class="${isAlert ? 'alert' : ''}" title="${escapeHtml(w.label_cn)}: ${fmtNum(w.balance, 2)} BTC"></span>`;
    })
    .join('');

  // KPI 2: High-Risk
  $('#highRiskCount').textContent = `${highlights.highRiskCount} ADDR`;

  // KPI 3: Hyperliquid
  const hlWallets = addresses.filter((a) => a.isHyperliquid);
  const totalHlPnl = hlWallets.reduce(
    (sum, a) => sum + (a.hyperliquid?.positions || []).reduce((ps, p) => ps + Number(p.unrealizedPnl || 0), 0),
    0
  );
  const effLev =
    highlights.hyperliquidTotalEquityUsd > 0
      ? (highlights.hyperliquidTotalNotionalUsd / highlights.hyperliquidTotalEquityUsd).toFixed(1)
      : '0.0';
  $('#hlNotional').textContent = fmtUsd(highlights.hyperliquidTotalNotionalUsd);
  $('#hlEquity').textContent = `EQ ${fmtUsd(highlights.hyperliquidTotalEquityUsd)}`;
  $('#hlLevBadge').textContent = `${effLev}x LEV`;
  const pnlEl = $('#hlPnlSummary');
  pnlEl.textContent = `PNL ${fmtUsd(totalHlPnl, true)}`;
  pnlEl.className = totalHlPnl >= 0 ? 'k-green' : 'k-red';

  // KPI 4: Alerts & Health
  $('#healthRatio').textContent = `${meta.healthyAddresses}/${meta.totalAddresses} OK`;
  $('#countHigh').textContent = state.alerts.filter((a) => a.severity === 'high').length;
  $('#countMed').textContent = state.alerts.filter((a) => a.severity === 'medium').length;
  $('#countInfo').textContent = state.alerts.filter((a) => a.severity === 'info').length;
  $('#baselineNotice').textContent = meta.isBaselineRun
    ? `BASELINE READY · SCAN ${(meta.durationMs / 1000).toFixed(1)}s`
    : `DEDUP ACTIVE · SCAN ${(meta.durationMs / 1000).toFixed(1)}s`;
}

function renderAlertFeed() {
  const container = $('#alertFeed');
  const filtered =
    state.alertSev === 'all'
      ? state.alerts
      : state.alerts.filter((a) => a.severity === state.alertSev);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-box">
        <strong>[STATUS: QUIET] 当前无未读触发告警 · 少而准模式运行中</strong>
        全部 53 个已核验地址基线正常。命中第 3 节高/中级阈值（币安新冷钱包对外转出、政府/黑客钱包动用、2010 休眠复活、Hyperliquid 变动 ≥$5M 等）时将在此置顶推送。
      </div>
    `;
    return;
  }

  container.innerHTML = `<div class="alert-list">${filtered
    .slice(0, 30)
    .map((a) => {
      const cls = a.severity === 'high' ? 'tag-red' : a.severity === 'medium' ? 'tag-amber' : 'tag-green';
      return `
        <article class="alert-item ${escapeHtml(a.severity)}">
          <div class="alert-head">
            <span class="alert-title">${escapeHtml(a.headline)}</span>
            <span class="tag ${cls}">${escapeHtml(a.level)}</span>
          </div>
          <div class="alert-stats mono">
            <span>${escapeHtml(a.timestampUtc8 || '')} UTC+8</span>
            <span class="k-amber">${escapeHtml(a.chain)}</span>
            <span>${fmtNum(a.amount, 4)} ${escapeHtml(a.asset)} (${fmtUsd(a.usdValue)})</span>
            <span>CP: ${escapeHtml(a.counterparty || 'UNKNOWN')}</span>
          </div>
          <p class="alert-desc">${escapeHtml(a.why_watch || '')}</p>
          <div class="alert-ops">
            ${a.explorerLink ? `<a class="cmd-btn-xs" href="${escapeHtml(a.explorerLink)}" target="_blank" rel="noopener">TX ↗</a>` : ''}
            ${a.arkmLink ? `<a class="cmd-btn-xs" href="${escapeHtml(a.arkmLink)}" target="_blank" rel="noopener">ARKHAM ↗</a>` : ''}
            <button class="cmd-btn-xs copy-alert-btn" data-msg="${escapeHtml(a.message)}">COPY ALERT</button>
          </div>
        </article>
      `;
    })
    .join('')}</div>`;

  container.querySelectorAll('.copy-alert-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.msg || '');
      showToast('COPIED CHINESE ALERT');
    });
  });
}

function renderRecentActivityTape() {
  const rows = state.snapshot.addresses
    .filter((a) => a.recentTxs && a.recentTxs.length > 0)
    .map((a) => ({ addr: a, tx: a.recentTxs[0] }))
    .sort((x, y) => (y.tx.timestampMs || 0) - (x.tx.timestampMs || 0))
    .slice(0, 12);

  $('#activityCountTag').textContent = `LATEST ${rows.length}`;
  $('#recentActivityBody').innerHTML = rows
    .map(({ addr, tx }) => {
      const dirTag =
        tx.direction === 'out'
          ? '<span class="tag tag-red">OUT ↗</span>'
          : tx.direction === 'in'
          ? '<span class="tag tag-green">IN ↙</span>'
          : `<span class="tag tag-dim">${escapeHtml(tx.direction.toUpperCase())}</span>`;
      const txVal = tx.amount > 0 ? `${fmtNum(tx.amount, tx.asset === 'USDT' || tx.asset === 'USDC' ? 0 : 2)} ${escapeHtml(tx.asset)}` : 'ACTIVITY';
      return `
        <tr>
          <td class="mono k-dim">${fmtTimeUtc8(tx.timestampMs)}</td>
          <td><span class="chain-chip chain-${addr.chain}">${addr.chain}</span></td>
          <td>
            <div class="entity-name truncate" style="max-width:230px" title="${escapeHtml(addr.label_cn)}">${escapeHtml(addr.label_cn)}</div>
          </td>
          <td>${dirTag}</td>
          <td class="num">${txVal}</td>
          <td class="num">${fmtUsd(addr.usdValue)}</td>
          <td class="mono"><a href="${escapeHtml(txUrl(addr.chain, tx.txid))}" target="_blank" rel="noopener">TX ↗</a></td>
        </tr>
      `;
    })
    .join('');
}

function renderHlRadar() {
  const hlList = state.snapshot.addresses.filter((a) => a.isHyperliquid);
  const items = [];

  for (const a of hlList) {
    const positions = a.hyperliquid?.positions || [];
    for (const p of positions) {
      const dist = liqDistancePct(p);
      const fillPct = dist !== null ? Math.max(6, Math.min(100, 100 - dist * 1.8)) : 20;
      const riskCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : 'safe';
      const shortName = a.label_cn.replace(/（.*）/, '').replace('关联 Hyperliquid ', ' ');
      items.push(`
        <div class="radar-item">
          <div class="radar-top">
            <span>
              <span class="tag ${p.side === 'LONG' ? 'tag-green' : 'tag-red'}">${p.side}</span>
              <strong class="mono" style="margin-left:5px">${escapeHtml(p.coin)} ${escapeHtml(p.leverage)}</strong>
              <span class="k-dim" style="margin-left:6px">${escapeHtml(shortName)}</span>
            </span>
            <span class="mono ${p.unrealizedPnl >= 0 ? 'k-green' : 'k-red'}">
              ${fmtUsd(p.positionValue)} · ${fmtUsd(p.unrealizedPnl, true)}
            </span>
          </div>
          <div class="liq-bar-wrap">
            <span>LIQ ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 1)}` : '--'}</span>
            <div class="liq-track"><div class="liq-fill ${riskCls}" style="width:${fillPct.toFixed(0)}%"></div></div>
            <span class="${riskCls === 'danger' ? 'k-red' : riskCls === 'warn' ? 'k-amber' : 'k-green'}">
              ${dist !== null ? `距强平 ${dist.toFixed(1)}%` : '--'}
            </span>
          </div>
        </div>
      `);
    }
  }

  $('#hlRadarBody').innerHTML =
    items.length > 0
      ? items.join('')
      : '<div class="k-dim mono">NO ACTIVE HYPERLIQUID POSITIONS</div>';
}

function renderBinanceMiniMatrix() {
  const list = state.snapshot.addresses.filter((a) => a.isBinanceNewCold);
  const maxBtc = Math.max(...list.map((a) => Number(a.balance || 0)), 1);

  $('#binanceMiniList').innerHTML = list
    .map((a) => {
      const pct = Math.min(100, (Number(a.balance || 0) / maxBtc) * 100);
      const name = a.label_cn.replace(/（推断.*）/, '');
      return `
        <div class="bn-row">
          <div>
            <div>
              <strong>${escapeHtml(name)}</strong>
              <a class="mono k-dim" style="margin-left:6px;font-size:11px" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">${shortAddr(a.address)} ↗</a>
            </div>
            <div class="bn-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
          </div>
          <div class="mono" style="text-align:right">
            <div class="k-amber">${fmtNum(a.balance, 2)} BTC</div>
            <div class="k-dim" style="font-size:11px">TX:${a.txCount ?? '--'} · ${fmtUsd(a.usdValue)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderEarlyMinerPanel() {
  const scan = state.snapshot.earlyMinerScan || {};
  $('#tipHeightBadge').textContent = scan.latestTipHeight
    ? `TIP #${fmtNum(scan.latestTipHeight, 0)}`
    : 'STANDBY';

  const blocks = scan.scannedBlocks || [];
  const hits = scan.p2pkHits || [];

  const rows = [
    `<div class="kv-row"><span class="k-dim">SCANNED BLOCKS</span><span class="mono">${blocks.length ? blocks.map((b) => `#${b.height}`).join(', ') : 'NONE'}</span></div>`,
    hits.length > 0
      ? hits
          .slice(0, 4)
          .map(
            (h) =>
              `<div class="kv-row"><span class="k-amber">BLOCK #${h.blockHeight} (${h.inputCount} P2PK)</span><a class="mono" href="${escapeHtml(h.explorerLink)}" target="_blank" rel="noopener">${fmtNum(h.btcAmount, 2)} BTC ↗</a></div>`
          )
          .join('')
      : `<div class="kv-row"><span class="k-dim">P2PK HITS</span><span class="k-green mono">0 HITS IN LATEST BLOCK</span></div>`,
    `<div class="kv-row"><span class="k-dim">RULE NOTE</span><span>${escapeHtml(scan.note || '')}</span></div>`,
  ];

  $('#earlyMinerPanel').innerHTML = rows.join('');
}

function getFilteredAddresses() {
  let list = [...state.snapshot.addresses];

  if (state.chainFilter === 'HYPERLIQUID') {
    list = list.filter((a) => a.isHyperliquid);
  } else if (state.chainFilter !== 'ALL') {
    list = list.filter((a) => a.chain === state.chainFilter);
  }

  if (state.catFilter === '__HIGH_RISK__') {
    list = list.filter(
      (a) =>
        a.category === '政府/执法' ||
        a.category === '黑客/被盗' ||
        a.category === '早期矿工/休眠'
    );
  } else if (state.catFilter !== 'ALL') {
    list = list.filter((a) => a.category === state.catFilter);
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter((a) =>
      [a.address, a.label_cn, a.category, a.why_watch, a.suggested_alert_threshold, a.publicTag]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  if (state.sortBy === 'usd_desc') {
    list.sort((a, b) => (b.usdValue || 0) - (a.usdValue || 0));
  } else if (state.sortBy === 'active_desc') {
    list.sort((a, b) => (b.lastActiveMs || 0) - (a.lastActiveMs || 0));
  } else if (state.sortBy === 'category') {
    list.sort((a, b) => a.category.localeCompare(b.category, 'zh-CN') || a.index - b.index);
  } else {
    list.sort((a, b) => a.index - b.index);
  }

  return list;
}

function renderWatchlistTable() {
  const list = getFilteredAddresses();
  const maxUsd = Math.max(...state.snapshot.addresses.map((a) => Number(a.usdValue || 0)), 1);
  $('#visibleCountText').textContent = `${list.length} / ${state.snapshot.addresses.length} ROWS`;

  const tbody = $('#watchlistBody');
  tbody.innerHTML = list
    .map((a) => {
      const isOpen = state.expandedKeys.has(a.addressKey);
      const balCell = a.isStablecoinContract
        ? '<span class="tag tag-dim">EVENT CONTRACT</span>'
        : a.isHyperliquid
        ? `${fmtUsd(a.hyperliquid?.accountValue)}<div class="bal-extra">NTL ${fmtUsd(a.hyperliquid?.totalNtlPos)}</div>`
        : `${fmtNum(a.balance, 2)} ${a.chain}`;

      const tokenSub = [
        a.usdtBalance && a.usdtBalance >= 1000 ? `USDT ${fmtUsd(a.usdtBalance)}` : '',
        a.usdcBalance && a.usdcBalance >= 1000 ? `USDC ${fmtUsd(a.usdcBalance)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const deltaHtml =
        a.balanceDeltaFromPrev && Math.abs(a.balanceDeltaFromPrev) >= 0.01
          ? `<div class="bal-extra ${a.balanceDeltaFromPrev > 0 ? 'k-green' : 'k-red'}">${a.balanceDeltaFromPrev > 0 ? '+' : ''}${fmtNum(a.balanceDeltaFromPrev, 2)} ${a.chain}</div>`
          : '';

      const usdPct = a.usdValue ? Math.max(2, Math.min(100, (a.usdValue / maxUsd) * 100)) : 0;

      const txsHtml =
        (a.recentTxs || []).length > 0
          ? a.recentTxs
              .slice(0, 4)
              .map(
                (tx) => `
              <div class="tx-row-mini">
                <span class="${tx.direction === 'out' ? 'k-red' : tx.direction === 'in' ? 'k-green' : ''}">
                  ${tx.direction.toUpperCase()} ${fmtNum(tx.amount, 2)} ${escapeHtml(tx.asset)}
                </span>
                <a href="${escapeHtml(txUrl(a.chain, tx.txid))}" target="_blank" rel="noopener">${fmtTimeUtc8(tx.timestampMs)} ↗</a>
              </div>`
              )
              .join('')
          : '<div class="k-dim mono">NO RECENT LARGE TXS</div>';

      return `
        <tr class="main-row" data-key="${escapeHtml(a.addressKey)}">
          <td class="mono k-dim">${String(a.index).padStart(2, '0')}</td>
          <td><span class="chain-chip chain-${a.chain}">${a.chain}</span></td>
          <td>
            <div class="entity-name">
              ${escapeHtml(a.label_cn)}
              ${a.isInferred ? '<span class="tag tag-amber" style="margin-left:4px">推断</span>' : ''}
              ${a.isHyperliquid ? '<span class="tag tag-cyan" style="margin-left:4px">HL</span>' : ''}
            </div>
            <div class="addr-sub">
              <span>${shortAddr(a.address)}</span>
              <button class="copy-icon" data-copy="${escapeHtml(a.address)}" title="复制完整地址">[COPY]</button>
              ${a.publicTag ? `<span>· ${escapeHtml(a.publicTag)}</span>` : ''}
            </div>
          </td>
          <td><span class="tag ${catTagClass(a.category)}">${escapeHtml(a.category)}</span></td>
          <td class="num">
            ${balCell}
            ${tokenSub ? `<div class="bal-extra">${tokenSub}</div>` : ''}
            ${deltaHtml}
          </td>
          <td class="num">
            <div>${a.isStablecoinContract ? '--' : fmtUsd(a.usdValue)}</div>
            ${usdPct > 0 ? `<div class="usd-bar-track"><div class="usd-bar-fill" style="width:${usdPct.toFixed(1)}%"></div></div>` : ''}
          </td>
          <td class="rule-col">${escapeHtml(a.suggested_alert_threshold)}</td>
          <td class="mono k-dim">${fmtTimeUtc8(a.lastActiveMs)}</td>
          <td><button class="cmd-btn-xs live-refresh-btn" data-key="${escapeHtml(a.addressKey)}">LIVE</button></td>
        </tr>
        <tr class="detail-row ${isOpen ? 'open' : ''}" data-detail-for="${escapeHtml(a.addressKey)}">
          <td colspan="9">
            <div class="forensic-grid">
              <div class="forensic-col">
                <h4>FORENSIC NOTES // 监控原因与来源核验</h4>
                <p style="margin:0 0 6px;color:var(--text)">${escapeHtml(a.why_watch)}</p>
                <div class="mono k-dim" style="font-size:11.5px;word-break:break-all">ADDR: ${escapeHtml(a.address)}</div>
                <div class="k-dim" style="font-size:11.5px;margin-top:4px">VERIFIED: ${escapeHtml(a.verified_onchain)}</div>
                <div class="forensic-links">
                  <a class="cmd-btn-xs" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">EXPLORER ↗</a>
                  <a class="cmd-btn-xs" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">ARKHAM ↗</a>
                  ${(a.sources || [])
                    .map((s, idx) => `<a class="cmd-btn-xs" href="${escapeHtml(s)}" target="_blank" rel="noopener">SRC ${idx + 1} ↗</a>`)
                    .join('')}
                </div>
              </div>
              <div class="forensic-col">
                <h4>RECENT CHAIN ACTIVITY</h4>
                ${txsHtml}
              </div>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('tr.main-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button, a')) return;
      const key = row.dataset.key;
      if (state.expandedKeys.has(key)) state.expandedKeys.delete(key);
      else state.expandedKeys.add(key);
      const detail = tbody.querySelector(`tr[data-detail-for="${CSS.escape(key)}"]`);
      if (detail) detail.classList.toggle('open');
    });
  });

  tbody.querySelectorAll('.copy-icon').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(btn.dataset.copy || '');
      showToast('ADDRESS COPIED');
    });
  });

  tbody.querySelectorAll('.live-refresh-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const item = state.snapshot.addresses.find((a) => a.addressKey === btn.dataset.key);
      if (!item) return;
      btn.disabled = true;
      btn.textContent = '...';
      try {
        await liveRefreshSingle(item);
        renderAll();
        showToast(`PING OK: ${shortAddr(item.address)}`);
      } catch (err) {
        showToast(`PING ERR: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'LIVE';
      }
    });
  });
}

function renderHyperliquidDesk() {
  const hlList = state.snapshot.addresses.filter((a) => a.isHyperliquid);
  const totalEq = hlList.reduce((s, a) => s + Number(a.hyperliquid?.accountValue || 0), 0);
  const totalNtl = hlList.reduce((s, a) => s + Number(a.hyperliquid?.totalNtlPos || 0), 0);
  const totalPnl = hlList.reduce(
    (s, a) => s + (a.hyperliquid?.positions || []).reduce((ps, p) => ps + Number(p.unrealizedPnl || 0), 0),
    0
  );
  const totalWithdrawable = hlList.reduce((s, a) => s + Number(a.hyperliquid?.withdrawable || 0), 0);

  $('#hlSummaryBar').innerHTML = `
    <div class="hl-sum-cell"><span>TOTAL ACCOUNT EQUITY</span><b>${fmtUsd(totalEq)}</b></div>
    <div class="hl-sum-cell"><span>TOTAL NOTIONAL EXPOSURE</span><b class="k-amber">${fmtUsd(totalNtl)}</b></div>
    <div class="hl-sum-cell"><span>UNREALIZED PNL (5 ACCTS)</span><b class="${totalPnl >= 0 ? 'k-green' : 'k-red'}">${fmtUsd(totalPnl, true)}</b></div>
    <div class="hl-sum-cell"><span>WITHDRAWABLE MARGIN</span><b>${fmtUsd(totalWithdrawable)}</b></div>
  `;

  $('#hlCardsGrid').innerHTML = hlList
    .map((a) => {
      const hl = a.hyperliquid;
      const positions = hl?.positions || [];
      const acctPnl = positions.reduce((s, p) => s + Number(p.unrealizedPnl || 0), 0);
      const acctLev = hl?.accountValue > 0 ? (hl.totalNtlPos / hl.accountValue).toFixed(1) : '0.0';

      const posHtml =
        positions.length > 0
          ? positions
              .map((p) => {
                const dist = liqDistancePct(p);
                const fillPct = dist !== null ? Math.max(6, Math.min(100, 100 - dist * 1.8)) : 20;
                const riskCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : 'safe';
                return `
                  <div class="hl-pos">
                    <div class="hl-pos-top">
                      <span>
                        <span class="tag ${p.side === 'LONG' ? 'tag-green' : 'tag-red'}">${p.side}</span>
                        <strong style="margin-left:6px">${escapeHtml(p.coin)}</strong>
                        <span class="k-dim">${escapeHtml(p.leverage)}</span>
                      </span>
                      <span class="${p.unrealizedPnl >= 0 ? 'k-green' : 'k-red'}">
                        ${fmtUsd(p.positionValue)} · PNL ${fmtUsd(p.unrealizedPnl, true)}
                      </span>
                    </div>
                    <div class="liq-bar-wrap">
                      <span>ENTRY $${fmtNum(p.entryPx, 2)} · LIQ ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 2)}` : '--'}</span>
                      <div class="liq-track"><div class="liq-fill ${riskCls}" style="width:${fillPct.toFixed(0)}%"></div></div>
                      <span class="${riskCls === 'danger' ? 'k-red' : riskCls === 'warn' ? 'k-amber' : 'k-green'}">
                        ${dist !== null ? `${dist.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                  </div>
                `;
              })
              .join('')
          : '<div class="k-dim mono">NO OPEN POSITIONS</div>';

      return `
        <article class="hl-card">
          <div class="hl-card-top">
            <div>
              <div class="entity-name">${escapeHtml(a.label_cn)}</div>
              <div class="addr-sub">
                <span>${shortAddr(a.address)}</span>
                <button class="copy-icon" data-copy="${escapeHtml(a.address)}">[COPY]</button>
              </div>
            </div>
            <span class="tag ${catTagClass(a.category)}">${escapeHtml(a.category)}</span>
          </div>

          <div class="hl-kpi-row">
            <div><span>EQUITY</span><b>${fmtUsd(hl?.accountValue)}</b></div>
            <div><span>NOTIONAL</span><b class="k-amber">${fmtUsd(hl?.totalNtlPos)}</b></div>
            <div><span>EFF LEV</span><b>${acctLev}x</b></div>
            <div><span>UPNL</span><b class="${acctPnl >= 0 ? 'k-green' : 'k-red'}">${fmtUsd(acctPnl, true)}</b></div>
          </div>

          ${posHtml}

          <div class="forensic-links">
            <a class="cmd-btn-xs" href="https://hypurrscan.io/address/${escapeHtml(a.address)}" target="_blank" rel="noopener">HYPURRSCAN ↗</a>
            <a class="cmd-btn-xs" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">ARKHAM ↗</a>
            <a class="cmd-btn-xs" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">ETHERSCAN ↗</a>
          </div>
        </article>
      `;
    })
    .join('');

  $('#hlCardsGrid').querySelectorAll('.copy-icon').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.copy || '');
      showToast('ADDRESS COPIED');
    });
  });
}

// ---------- Single-Address Live Browser Refresh ----------
async function liveRefreshSingle(item) {
  const prices = state.snapshot.prices || { BTC: 0, ETH: 0, SOL: 0 };

  if (item.chain === 'BTC') {
    const res = await fetch(`https://mempool.space/api/address/${item.address}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const bal =
      (Number(info.chain_stats?.funded_txo_sum || 0) - Number(info.chain_stats?.spent_txo_sum || 0)) / 1e8;
    item.balance = bal;
    item.txCount = Number(info.chain_stats?.tx_count || 0);
    item.usdValue = Math.round(bal * prices.BTC);
  } else if (item.isHyperliquid) {
    const res = await fetch('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'clearinghouseState', user: item.address }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const st = await res.json();
    const positions = (st.assetPositions || [])
      .map((ap) => ap.position)
      .filter((p) => p && Number(p.szi || 0) !== 0)
      .map((p) => ({
        coin: p.coin,
        side: Number(p.szi) > 0 ? 'LONG' : 'SHORT',
        size: Math.abs(Number(p.szi)),
        signedSize: Number(p.szi),
        entryPx: Number(p.entryPx || 0),
        positionValue: Math.abs(Number(p.positionValue || 0)),
        unrealizedPnl: Number(p.unrealizedPnl || 0),
        leverage: p.leverage?.value ? `${p.leverage.value}x ${p.leverage.type || ''}`.trim() : '-',
        liquidationPx: p.liquidationPx ? Number(p.liquidationPx) : null,
      }));
    item.hyperliquid = {
      provider: 'api.hyperliquid.xyz',
      accountValue: Number(st.marginSummary?.accountValue || 0),
      totalNtlPos: Number(st.marginSummary?.totalNtlPos || 0),
      withdrawable: Number(st.withdrawable || 0),
      positions,
    };
    item.usdValue = Math.round(item.hyperliquid.accountValue);
  } else if (item.chain === 'ETH') {
    const res = await fetch(`https://eth.blockscout.com/api/v2/addresses/${item.address}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const bal = Number(info.coin_balance || 0) / 1e18;
    item.balance = bal;
    item.usdValue = Math.round(bal * prices.ETH + Number(item.usdtBalance || 0) + Number(item.usdcBalance || 0));
  } else if (item.chain === 'SOL') {
    const res = await fetch('https://solana-rpc.publicnode.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [item.address] }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const bal = Number(data?.result?.value || 0) / 1e9;
    item.balance = bal;
    item.usdValue = Math.round(bal * prices.SOL);
  }
}

// ---------- Navigation & Hotkeys ----------
function switchTab(tabName) {
  state.activeTab = tabName;
  $$('.fn-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  $$('.view').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

function initEvents() {
  $$('.fn-tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  $('#reloadDataBtn').addEventListener('click', () => loadData(true));
  $('#jumpHlBtn').addEventListener('click', () => switchTab('hyperliquid'));

  $$('#alertSevFilters .seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.alertSev = btn.dataset.sev;
      $$('#alertSevFilters .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderAlertFeed();
    });
  });

  $$('#chainFilters .seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chainFilter = btn.dataset.chain;
      $$('#chainFilters .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderWatchlistTable();
    });
  });

  $$('#categoryFilters .seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catFilter = btn.dataset.cat;
      $$('#categoryFilters .seg').forEach((b) => b.classList.toggle('active', b === btn));
      renderWatchlistTable();
    });
  });

  $('#searchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderWatchlistTable();
  });

  $('#sortSelect').addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderWatchlistTable();
  });

  $$('.kpi-box.clickable').forEach((card) => {
    card.addEventListener('click', () => {
      const qf = card.dataset.quickFilter || '';
      if (qf === 'chain:HYPERLIQUID') {
        switchTab('hyperliquid');
        return;
      }
      switchTab('watchlist');
      state.chainFilter = 'ALL';
      $$('#chainFilters .seg').forEach((b) => b.classList.toggle('active', b.dataset.chain === 'ALL'));
      if (qf.startsWith('category:')) {
        const cat = qf.slice('category:'.length);
        state.catFilter = cat;
        $$('#categoryFilters .seg').forEach((b) => b.classList.toggle('active', b.dataset.cat === cat));
      } else if (qf === 'risk:high') {
        state.catFilter = '__HIGH_RISK__';
        $$('#categoryFilters .seg').forEach((b) => b.classList.remove('active'));
      }
      renderWatchlistTable();
    });
  });

  $('#refreshAllHlBtn').addEventListener('click', async () => {
    if (!state.snapshot) return;
    const btn = $('#refreshAllHlBtn');
    btn.disabled = true;
    btn.textContent = 'PINGING...';
    try {
      const hlItems = state.snapshot.addresses.filter((a) => a.isHyperliquid);
      await Promise.all(hlItems.map((item) => liveRefreshSingle(item)));
      state.snapshot.highlights.hyperliquidTotalEquityUsd = Math.round(
        hlItems.reduce((s, w) => s + Number(w.hyperliquid?.accountValue || 0), 0)
      );
      state.snapshot.highlights.hyperliquidTotalNotionalUsd = Math.round(
        hlItems.reduce((s, w) => s + Number(w.hyperliquid?.totalNtlPos || 0), 0)
      );
      renderAll();
      showToast('ALL 5 HYPERLIQUID ACCOUNTS UPDATED');
    } catch (err) {
      showToast(`PING FAILED: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'LIVE PING ALL 5';
    }
  });

  // Terminal Keyboard Shortcuts (1-4, /, R)
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === '1') switchTab('overview');
    else if (e.key === '2') switchTab('watchlist');
    else if (e.key === '3') switchTab('hyperliquid');
    else if (e.key === '4') switchTab('rules');
    else if (e.key === '/') {
      e.preventDefault();
      switchTab('watchlist');
      $('#searchInput')?.focus();
    } else if (e.key === 'r' || e.key === 'R') {
      loadData(true);
    }
  });
}

updateClock();
setInterval(updateClock, 1000);
initEvents();
loadData(false);

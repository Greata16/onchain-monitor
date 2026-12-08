/**
 * OnChain Watch — UI/UX Pro Max Interactive Dashboard
 * Design System: Bitcoin DeFi (#81) + Web3 Triple Typography (#70) + Real-Time Monitoring (#31)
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

const COPY_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;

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

function catChipClass(cat) {
  if (cat === 'Binance新冷钱包') return 'chip-gold';
  if (cat === '政府/执法' || cat === '黑客/被盗') return 'chip-red';
  if (cat === '早期矿工/休眠') return 'chip-amber';
  if (cat === '巨鲸/聪明钱') return 'chip-green';
  if (cat === '稳定币/托管') return 'chip-cyan';
  return 'chip-muted';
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
  return pos.side === 'LONG'
    ? ((spot - pos.liquidationPx) / spot) * 100
    : ((pos.liquidationPx - spot) / spot) * 100;
}

// ---------- Data Fetching ----------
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
    if (bustCache) showToast('已加载最新链上快照');
  } catch (err) {
    console.error(err);
    $('#alertFeed').innerHTML = `
      <div class="quiet-card">
        <div>
          <strong>暂未读取到快照数据（data/snapshot.json）</strong>
          <p>请等待 GitHub Actions 完成抓取或本地运行 npm run monitor。(${escapeHtml(err.message)})</p>
        </div>
      </div>
    `;
  }
}

// ---------- Rendering ----------
function renderAll() {
  if (!state.snapshot) return;
  renderHeaderAndKpis();
  renderAlertFeed();
  renderLedgerTimeline();
  renderHlRadar();
  renderBinanceVaults();
  renderEarlyMinerPanel();
  renderWatchlistTable();
  renderHyperliquidDesk();
}

function renderHeaderAndKpis() {
  const { meta, prices, sourceHealth, highlights, addresses } = state.snapshot;

  $('#updatedAt').textContent = `更新于 ${meta.updatedAtUtc8} UTC+8`;
  $('#priceBtc').textContent = prices?.BTC ? `$${fmtNum(prices.BTC, 0)}` : '--';
  $('#priceEth').textContent = prices?.ETH ? `$${fmtNum(prices.ETH, 0)}` : '--';
  $('#priceSol').textContent = prices?.SOL ? `$${fmtNum(prices.SOL, 2)}` : '--';
  $('#totalUsd').textContent = fmtUsd(meta.totalTrackedUsd);

  const sources = [
    ['Mempool', sourceHealth.btc],
    ['Blockscout', sourceHealth.eth],
    ['Hyperliquid', sourceHealth.hyperliquid],
    ['Solana RPC', sourceHealth.sol],
  ];
  $('#sourceHealth').innerHTML = sources
    .map(([name, info]) => `<span class="src-chip ${info?.ok !== false ? 'ok' : 'err'}" title="${escapeHtml(info?.provider || '')}">${name}</span>`)
    .join('');

  // Hero Card: Binance New Cold 1-8
  const bn = highlights.binanceNewCold;
  $('#binanceNewBtc').textContent = `${fmtNum(bn.totalBtc, 2)} BTC`;
  $('#binanceNewUsd').textContent = `≈ ${fmtUsd(bn.totalUsd)}`;
  const bnStatus = $('#binanceNewStatus');
  if (bn.anyOutflowDetected) {
    bnStatus.textContent = '检测到转出';
    bnStatus.className = 'status-chip chip-red';
  } else {
    bnStatus.textContent = '0 转出 · 稳态';
    bnStatus.className = 'status-chip chip-green';
  }

  const bnWallets = addresses.filter((a) => a.isBinanceNewCold);
  $('#binanceVaultSegments').innerHTML = bnWallets
    .map((w) => {
      const alert = Number(w.balanceDeltaFromPrev || 0) < -0.0001;
      return `<span class="${alert ? 'alert' : ''}" title="${escapeHtml(w.label_cn)}: ${fmtNum(w.balance, 2)} BTC"></span>`;
    })
    .join('');

  // High-Risk
  $('#highRiskCount').textContent = `${highlights.highRiskCount} 个地址`;

  // Hyperliquid
  const hlWallets = addresses.filter((a) => a.isHyperliquid);
  const totalHlPnl = hlWallets.reduce(
    (s, a) => s + (a.hyperliquid?.positions || []).reduce((ps, p) => ps + Number(p.unrealizedPnl || 0), 0),
    0
  );
  const effLev =
    highlights.hyperliquidTotalEquityUsd > 0
      ? (highlights.hyperliquidTotalNotionalUsd / highlights.hyperliquidTotalEquityUsd).toFixed(1)
      : '0.0';
  $('#hlNotional').textContent = fmtUsd(highlights.hyperliquidTotalNotionalUsd);
  $('#hlEquity').textContent = `权益 ${fmtUsd(highlights.hyperliquidTotalEquityUsd)}`;
  $('#hlLevBadge').textContent = `${effLev}x 杠杆`;
  const pnlEl = $('#hlPnlSummary');
  pnlEl.textContent = `盈亏 ${fmtUsd(totalHlPnl, true)}`;
  pnlEl.className = totalHlPnl >= 0 ? 'c-green' : 'c-red';

  // Alerts & Health
  $('#healthRatio').textContent = `${meta.healthyAddresses} / ${meta.totalAddresses} 正常`;
  $('#countHigh').textContent = state.alerts.filter((a) => a.severity === 'high').length;
  $('#countMed').textContent = state.alerts.filter((a) => a.severity === 'medium').length;
  $('#countInfo').textContent = state.alerts.filter((a) => a.severity === 'info').length;
  $('#baselineNotice').textContent = meta.isBaselineRun
    ? `首次基线已建立 · 扫描耗时 ${(meta.durationMs / 1000).toFixed(1)}s`
    : `自动去重降噪生效中 · 耗时 ${(meta.durationMs / 1000).toFixed(1)}s`;
}

function renderAlertFeed() {
  const container = $('#alertFeed');
  const filtered =
    state.alertSev === 'all'
      ? state.alerts
      : state.alerts.filter((a) => a.severity === state.alertSev);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="quiet-card">
        <div class="quiet-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div>
          <strong>当前无触发告警 · 53 个已核验地址基线稳态运行中</strong>
          <p>严格执行“少而准”过滤：仅当币安新冷钱包对外转出、政府/黑客钱包动用、2010 沉睡苏醒或 Hyperliquid 变动 ≥ $5M 等达到阈值时才会在此置顶推送。</p>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `<div class="alert-stack">${filtered
    .slice(0, 30)
    .map((a) => {
      const chipCls = a.severity === 'high' ? 'chip-red' : a.severity === 'medium' ? 'chip-amber' : 'chip-green';
      return `
        <article class="alert-card ${escapeHtml(a.severity)}">
          <div class="alert-top">
            <span class="alert-title">${escapeHtml(a.headline)}</span>
            <span class="status-chip ${chipCls}">${escapeHtml(a.level)}</span>
          </div>
          <div class="alert-meta mono">
            <span>${escapeHtml(a.timestampUtc8 || '')} UTC+8</span>
            <span class="c-gold">${escapeHtml(a.chain)}</span>
            <span>${fmtNum(a.amount, 4)} ${escapeHtml(a.asset)} (${fmtUsd(a.usdValue)})</span>
            <span>对手方：${escapeHtml(a.counterparty || '未知')}</span>
          </div>
          <p class="alert-why">${escapeHtml(a.why_watch || '')}</p>
          <div class="action-row">
            ${a.explorerLink ? `<a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.explorerLink)}" target="_blank" rel="noopener">链上交易 ↗</a>` : ''}
            ${a.arkmLink ? `<a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.arkmLink)}" target="_blank" rel="noopener">Arkham ↗</a>` : ''}
            <button class="pill-btn pill-sm pill-ghost copy-alert-btn" data-msg="${escapeHtml(a.message)}">复制中文告警</button>
          </div>
        </article>
      `;
    })
    .join('')}</div>`;

  container.querySelectorAll('.copy-alert-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.msg || '');
      showToast('已复制标准中文告警');
    });
  });
}

function renderLedgerTimeline() {
  const rows = state.snapshot.addresses
    .filter((a) => a.recentTxs && a.recentTxs.length > 0)
    .map((a) => ({ addr: a, tx: a.recentTxs[0] }))
    .sort((x, y) => (y.tx.timestampMs || 0) - (x.tx.timestampMs || 0))
    .slice(0, 12);

  $('#activityCountTag').textContent = `最新 ${rows.length} 笔`;

  $('#recentTimeline').innerHTML = rows
    .map(({ addr, tx }) => {
      const isOut = tx.direction === 'out';
      const isIn = tx.direction === 'in';
      const nodeCls = isOut ? 'out' : isIn ? 'in' : 'other';
      const dirBadge = isOut
        ? '<span class="status-chip chip-red">转出</span>'
        : isIn
        ? '<span class="status-chip chip-green">转入</span>'
        : `<span class="status-chip chip-muted">${escapeHtml(tx.direction)}</span>`;

      const amountTxt =
        tx.amount > 0
          ? `${isOut ? '-' : isIn ? '+' : ''}${fmtNum(tx.amount, tx.asset === 'USDT' || tx.asset === 'USDC' ? 0 : 2)} ${escapeHtml(tx.asset)}`
          : '链上交互';

      return `
        <div class="ledger-item">
          <span class="ledger-node ${nodeCls}"></span>
          <div class="ledger-main">
            <div class="ledger-title-row">
              <span class="chain-badge chain-${addr.chain}">${addr.chain}</span>
              ${dirBadge}
              <span class="ledger-entity">${escapeHtml(addr.label_cn)}</span>
            </div>
            <div class="ledger-sub mono">
              ${fmtTimeUtc8(tx.timestampMs)} UTC+8 · ${shortAddr(addr.address)} ·
              <a href="${escapeHtml(txUrl(addr.chain, tx.txid))}" target="_blank" rel="noopener">查看交易 ↗</a>
            </div>
          </div>
          <div class="ledger-right mono">
            <div class="ledger-amount ${isOut ? 'c-red' : isIn ? 'c-green' : ''}">${amountTxt}</div>
            <div class="ledger-bal">当前估值 ${fmtUsd(addr.usdValue)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderHlRadar() {
  const hlList = state.snapshot.addresses.filter((a) => a.isHyperliquid);
  const cards = [];

  for (const a of hlList) {
    for (const p of a.hyperliquid?.positions || []) {
      const dist = liqDistancePct(p);
      const fillPct = dist !== null ? Math.max(8, Math.min(100, 100 - dist * 1.8)) : 20;
      const riskCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : 'safe';
      const shortLabel = a.label_cn.replace(/（.*）/, '').replace('关联 Hyperliquid ', ' ');
      cards.push(`
        <div class="radar-card">
          <div class="radar-top">
            <div>
              <span class="status-chip ${p.side === 'LONG' ? 'chip-green' : 'chip-red'}">${p.side}</span>
              <strong class="mono" style="margin-left:6px">${escapeHtml(p.coin)} ${escapeHtml(p.leverage)}</strong>
              <span class="c-muted" style="margin-left:6px;font-size:12px">${escapeHtml(shortLabel)}</span>
            </div>
            <span class="mono ${p.unrealizedPnl >= 0 ? 'c-green' : 'c-red'}">
              ${fmtUsd(p.positionValue)} · ${fmtUsd(p.unrealizedPnl, true)}
            </span>
          </div>
          <div class="gauge-row mono">
            <span>强平 ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 1)}` : '--'}</span>
            <div class="gauge-track"><div class="gauge-fill ${riskCls}" style="width:${fillPct.toFixed(0)}%"></div></div>
            <span class="${riskCls === 'danger' ? 'c-red' : riskCls === 'warn' ? 'c-amber' : 'c-green'}">
              ${dist !== null ? `距强平 ${dist.toFixed(1)}%` : '--'}
            </span>
          </div>
        </div>
      `);
    }
  }

  $('#hlRadarBody').innerHTML =
    cards.length > 0 ? cards.join('') : '<div class="c-muted">暂无未平仓合约</div>';
}

function renderBinanceVaults() {
  const list = state.snapshot.addresses.filter((a) => a.isBinanceNewCold);
  const maxBtc = Math.max(...list.map((a) => Number(a.balance || 0)), 1);

  $('#binanceMiniList').innerHTML = list
    .map((a) => {
      const pct = Math.min(100, (Number(a.balance || 0) / maxBtc) * 100);
      const name = a.label_cn.replace(/（推断.*）/, '');
      return `
        <div class="vault-row">
          <div class="vault-top">
            <div>
              <strong>${escapeHtml(name)}</strong>
              <a class="mono c-muted" style="margin-left:6px;font-size:11.5px" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">${shortAddr(a.address)} ↗</a>
            </div>
            <div class="mono">
              <strong class="c-gold">${fmtNum(a.balance, 2)} BTC</strong>
              <span class="c-muted" style="font-size:11px;margin-left:6px">tx:${a.txCount ?? '--'}</span>
            </div>
          </div>
          <div class="vault-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>
      `;
    })
    .join('');
}

function renderEarlyMinerPanel() {
  const scan = state.snapshot.earlyMinerScan || {};
  $('#tipHeightBadge').textContent = scan.latestTipHeight
    ? `Tip #${fmtNum(scan.latestTipHeight, 0)}`
    : '待扫块';

  const blocks = scan.scannedBlocks || [];
  const hits = scan.p2pkHits || [];

  $('#earlyMinerPanel').innerHTML = `
    <div class="scanner-row">
      <span class="c-muted">最近扫描区块</span>
      <span class="mono">${blocks.length ? blocks.map((b) => `#${b.height}`).join(', ') : '暂无'}</span>
    </div>
    ${
      hits.length > 0
        ? hits
            .slice(0, 4)
            .map(
              (h) => `
          <div class="scanner-row">
            <span class="c-gold">区块 #${h.blockHeight} · ${h.inputCount} 笔 P2PK</span>
            <a class="mono" href="${escapeHtml(h.explorerLink)}" target="_blank" rel="noopener">${fmtNum(h.btcAmount, 2)} BTC ↗</a>
          </div>`
            )
            .join('')
        : `<div class="scanner-row"><span class="c-muted">P2PK 命中情况</span><span class="c-green mono">0 异动</span></div>`
    }
    <div class="scanner-row">
      <span class="c-muted">核验说明</span>
      <span style="text-align:right;max-width:68%">${escapeHtml(scan.note || '')}</span>
    </div>
  `;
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
  $('#visibleCountText').textContent = `${list.length} / ${state.snapshot.addresses.length} 地址`;

  const tbody = $('#watchlistBody');
  tbody.innerHTML = list
    .map((a) => {
      const isOpen = state.expandedKeys.has(a.addressKey);
      const balCell = a.isStablecoinContract
        ? '<span class="status-chip chip-muted">事件合约</span>'
        : a.isHyperliquid
        ? `${fmtUsd(a.hyperliquid?.accountValue)}<div class="sub-bal">仓位 ${fmtUsd(a.hyperliquid?.totalNtlPos)}</div>`
        : `${fmtNum(a.balance, 2)} ${a.chain}`;

      const tokenSub = [
        a.usdtBalance && a.usdtBalance >= 1000 ? `USDT ${fmtUsd(a.usdtBalance)}` : '',
        a.usdcBalance && a.usdcBalance >= 1000 ? `USDC ${fmtUsd(a.usdcBalance)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const deltaHtml =
        a.balanceDeltaFromPrev && Math.abs(a.balanceDeltaFromPrev) >= 0.01
          ? `<div class="sub-bal ${a.balanceDeltaFromPrev > 0 ? 'c-green' : 'c-red'}">${a.balanceDeltaFromPrev > 0 ? '+' : ''}${fmtNum(a.balanceDeltaFromPrev, 2)} ${a.chain}</div>`
          : '';

      const usdPct = a.usdValue ? Math.max(3, Math.min(100, (a.usdValue / maxUsd) * 100)) : 0;

      const txsHtml =
        (a.recentTxs || []).length > 0
          ? a.recentTxs
              .slice(0, 4)
              .map(
                (tx) => `
              <div class="tx-mini">
                <span class="${tx.direction === 'out' ? 'c-red' : tx.direction === 'in' ? 'c-green' : ''}">
                  ${tx.direction === 'out' ? '转出' : tx.direction === 'in' ? '转入' : tx.direction} ${fmtNum(tx.amount, 2)} ${escapeHtml(tx.asset)}
                </span>
                <a href="${escapeHtml(txUrl(a.chain, tx.txid))}" target="_blank" rel="noopener">${fmtTimeUtc8(tx.timestampMs)} ↗</a>
              </div>`
              )
              .join('')
          : '<div class="c-muted" style="font-size:12px">暂无近期大额流水记录</div>';

      return `
        <tr class="main-row" data-key="${escapeHtml(a.addressKey)}">
          <td class="mono c-muted">${String(a.index).padStart(2, '0')}</td>
          <td><span class="chain-badge chain-${a.chain}">${a.chain}</span></td>
          <td>
            <div class="entity-title">
              ${escapeHtml(a.label_cn)}
              ${a.isInferred ? '<span class="status-chip chip-amber" style="margin-left:5px;font-size:10.5px">推断</span>' : ''}
              ${a.isHyperliquid ? '<span class="status-chip chip-cyan" style="margin-left:5px;font-size:10.5px">HL</span>' : ''}
            </div>
            <div class="addr-row">
              <span>${shortAddr(a.address)}</span>
              <button class="copy-btn" data-copy="${escapeHtml(a.address)}" title="复制完整地址" aria-label="复制地址">${COPY_SVG}</button>
              ${a.publicTag ? `<span>· ${escapeHtml(a.publicTag)}</span>` : ''}
            </div>
          </td>
          <td><span class="status-chip ${catChipClass(a.category)}">${escapeHtml(a.category)}</span></td>
          <td class="num">
            ${balCell}
            ${tokenSub ? `<div class="sub-bal">${tokenSub}</div>` : ''}
            ${deltaHtml}
          </td>
          <td class="num">
            <div>${a.isStablecoinContract ? '--' : fmtUsd(a.usdValue)}</div>
            ${usdPct > 0 ? `<div class="usd-bar"><i style="width:${usdPct.toFixed(1)}%"></i></div>` : ''}
          </td>
          <td class="rule-cell">${escapeHtml(a.suggested_alert_threshold)}</td>
          <td class="mono c-muted" style="font-size:12px">${fmtTimeUtc8(a.lastActiveMs)}</td>
          <td class="num"><button class="pill-btn pill-sm pill-ghost live-refresh-btn" data-key="${escapeHtml(a.addressKey)}">实时查</button></td>
        </tr>
        <tr class="detail-row ${isOpen ? 'open' : ''}" data-detail-for="${escapeHtml(a.addressKey)}">
          <td colspan="9">
            <div class="detail-grid">
              <div class="detail-col">
                <h4>监控原因与公开核验</h4>
                <p style="margin:0 0 8px;font-size:13px;color:var(--fg-secondary)">${escapeHtml(a.why_watch)}</p>
                <div class="mono c-muted" style="font-size:11.5px;word-break:break-all">地址：${escapeHtml(a.address)}</div>
                <div class="c-muted" style="font-size:11.5px;margin:4px 0 10px">核验：${escapeHtml(a.verified_onchain)}</div>
                <div class="action-row">
                  <a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">区块浏览器 ↗</a>
                  <a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">Arkham ↗</a>
                  ${(a.sources || [])
                    .map((s, idx) => `<a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(s)}" target="_blank" rel="noopener">来源 ${idx + 1} ↗</a>`)
                    .join('')}
                </div>
              </div>
              <div class="detail-col">
                <h4>近期链上记录</h4>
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

  tbody.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(btn.dataset.copy || '');
      showToast('已复制地址到剪贴板');
    });
  });

  tbody.querySelectorAll('.live-refresh-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const item = state.snapshot.addresses.find((a) => a.addressKey === btn.dataset.key);
      if (!item) return;
      btn.disabled = true;
      btn.textContent = '查询中…';
      try {
        await liveRefreshSingle(item);
        renderAll();
        showToast(`已实时刷新 ${shortAddr(item.address)}`);
      } catch (err) {
        showToast(`刷新失败：${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = '实时查';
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
    <div class="hl-sum-box"><span>总账户权益</span><b>${fmtUsd(totalEq)}</b></div>
    <div class="hl-sum-box"><span>总名义仓位</span><b class="c-gold">${fmtUsd(totalNtl)}</b></div>
    <div class="hl-sum-box"><span>合计未实现盈亏</span><b class="${totalPnl >= 0 ? 'c-green' : 'c-red'}">${fmtUsd(totalPnl, true)}</b></div>
    <div class="hl-sum-box"><span>可提现保证金</span><b>${fmtUsd(totalWithdrawable)}</b></div>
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
                const fillPct = dist !== null ? Math.max(8, Math.min(100, 100 - dist * 1.8)) : 20;
                const riskCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : 'safe';
                return `
                  <div class="hl-pos">
                    <div class="hl-pos-top">
                      <span>
                        <span class="status-chip ${p.side === 'LONG' ? 'chip-green' : 'chip-red'}">${p.side}</span>
                        <strong style="margin-left:6px">${escapeHtml(p.coin)}</strong>
                        <span class="c-muted">${escapeHtml(p.leverage)}</span>
                      </span>
                      <span class="${p.unrealizedPnl >= 0 ? 'c-green' : 'c-red'}">
                        ${fmtUsd(p.positionValue)} · ${fmtUsd(p.unrealizedPnl, true)}
                      </span>
                    </div>
                    <div class="gauge-row mono">
                      <span>开仓 $${fmtNum(p.entryPx, 2)} · 强平 ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 2)}` : '--'}</span>
                      <div class="gauge-track"><div class="gauge-fill ${riskCls}" style="width:${fillPct.toFixed(0)}%"></div></div>
                      <span class="${riskCls === 'danger' ? 'c-red' : riskCls === 'warn' ? 'c-amber' : 'c-green'}">
                        ${dist !== null ? `${dist.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                  </div>
                `;
              })
              .join('')
          : '<div class="c-muted" style="font-size:12.5px">当前无持仓</div>';

      return `
        <article class="hl-card">
          <div class="hl-card-top">
            <div>
              <div class="entity-title">${escapeHtml(a.label_cn)}</div>
              <div class="addr-row">
                <span>${shortAddr(a.address)}</span>
                <button class="copy-btn" data-copy="${escapeHtml(a.address)}" title="复制地址">${COPY_SVG}</button>
              </div>
            </div>
            <span class="status-chip ${catChipClass(a.category)}">${escapeHtml(a.category)}</span>
          </div>

          <div class="hl-kpis">
            <div><span>账户权益</span><b>${fmtUsd(hl?.accountValue)}</b></div>
            <div><span>名义仓位</span><b class="c-gold">${fmtUsd(hl?.totalNtlPos)}</b></div>
            <div><span>实际杠杆</span><b>${acctLev}x</b></div>
            <div><span>未实现盈亏</span><b class="${acctPnl >= 0 ? 'c-green' : 'c-red'}">${fmtUsd(acctPnl, true)}</b></div>
          </div>

          ${posHtml}

          <div class="action-row">
            <a class="pill-btn pill-sm pill-ghost" href="https://hypurrscan.io/address/${escapeHtml(a.address)}" target="_blank" rel="noopener">Hypurrscan ↗</a>
            <a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">Arkham ↗</a>
            <a class="pill-btn pill-sm pill-ghost" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">Etherscan ↗</a>
          </div>
        </article>
      `;
    })
    .join('');

  $('#hlCardsGrid').querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.copy || '');
      showToast('已复制地址');
    });
  });
}

// ---------- Live Single-Address Browser Ping ----------
async function liveRefreshSingle(item) {
  const prices = state.snapshot.prices || { BTC: 0, ETH: 0, SOL: 0 };

  if (item.chain === 'BTC') {
    const res = await fetch(`https://mempool.space/api/address/${item.address}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const bal = (Number(info.chain_stats?.funded_txo_sum || 0) - Number(info.chain_stats?.spent_txo_sum || 0)) / 1e8;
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

// ---------- Navigation & Shortcuts ----------
function switchTab(tabName) {
  state.activeTab = tabName;
  $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  $$('.view').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

function initEvents() {
  $$('.nav-tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  $('#reloadDataBtn').addEventListener('click', () => loadData(true));
  $('#jumpHlBtn').addEventListener('click', () => switchTab('hyperliquid'));

  $$('#alertSevFilters .chip-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.alertSev = btn.dataset.sev;
      $$('#alertSevFilters .chip-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderAlertFeed();
    });
  });

  $$('#chainFilters .chip-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chainFilter = btn.dataset.chain;
      $$('#chainFilters .chip-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderWatchlistTable();
    });
  });

  $$('#categoryFilters .chip-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catFilter = btn.dataset.cat;
      $$('#categoryFilters .chip-tab').forEach((b) => b.classList.toggle('active', b === btn));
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

  $$('.card.clickable').forEach((card) => {
    card.addEventListener('click', () => {
      const qf = card.dataset.quickFilter || '';
      if (qf === 'chain:HYPERLIQUID') {
        switchTab('hyperliquid');
        return;
      }
      switchTab('watchlist');
      state.chainFilter = 'ALL';
      $$('#chainFilters .chip-tab').forEach((b) => b.classList.toggle('active', b.dataset.chain === 'ALL'));
      if (qf.startsWith('category:')) {
        const cat = qf.slice('category:'.length);
        state.catFilter = cat;
        $$('#categoryFilters .chip-tab').forEach((b) => b.classList.toggle('active', b.dataset.cat === cat));
      } else if (qf === 'risk:high') {
        state.catFilter = '__HIGH_RISK__';
        $$('#categoryFilters .chip-tab').forEach((b) => b.classList.remove('active'));
      }
      renderWatchlistTable();
    });
  });

  $('#refreshAllHlBtn').addEventListener('click', async () => {
    if (!state.snapshot) return;
    const btn = $('#refreshAllHlBtn');
    btn.disabled = true;
    btn.querySelector('span').textContent = '刷新中…';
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
      showToast('已实时刷新全部 5 个 Hyperliquid 账户');
    } catch (err) {
      showToast(`刷新失败：${err.message}`);
    } finally {
      btn.disabled = false;
      btn.querySelector('span').textContent = '实时刷新 5 账户';
    }
  });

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

/**
 * OnChain Watch — Music Streaming Style (Dark Mode OLED + Vibrant & Block-based)
 * Exact visual vocabulary from uupm.cc/demo/music-streaming (Melodify)
 */

const state = {
  snapshot: null,
  alerts: [],
  activeTab: 'overview',
  activeDeck: 'tornado',
  alertSev: 'all',
  chainFilter: 'ALL',
  catFilter: 'ALL',
  searchQuery: '',
  sortBy: 'index',
  expandedKeys: new Set(),
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const ALBUM_GRADIENTS = [
  'linear-gradient(135deg, #1DB954 0%, #0D3B26 100%)',
  'linear-gradient(135deg, #9333EA 0%, #2D1154 100%)',
  'linear-gradient(135deg, #FF1493 0%, #4A0D2E 100%)',
  'linear-gradient(135deg, #00D4FF 0%, #0D334A 100%)',
  'linear-gradient(135deg, #FFB800 0%, #4D3300 100%)',
  'linear-gradient(135deg, #1ED760 0%, #143A40 100%)',
  'linear-gradient(135deg, #A855F7 0%, #FF1493 100%)',
  'linear-gradient(135deg, #00D4FF 0%, #9333EA 100%)',
];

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
  if (cat === 'Binance新冷钱包') return 'sev-info';
  if (cat === '政府/执法' || cat === '黑客/被盗') return 'sev-high';
  if (cat === '早期矿工/休眠') return 'sev-med';
  if (cat === '巨鲸/聪明钱') return 'sev-purple';
  if (cat === '稳定币/托管') return 'sev-cyan';
  return 'sev-dim';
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

function renderStaticWaveform() {
  const heights = [12, 22, 16, 28, 19, 32, 24, 14, 26, 30, 18, 12, 25, 34, 22, 16, 29, 21, 13, 27, 31, 20, 15, 28, 24, 17, 29, 22, 14, 19];
  $('#heroWaveform').innerHTML = heights
    .map((h, i) => `<span class="waveform-bar ${i % 7 === 0 ? 'accent' : ''}" style="height:${h}px"></span>`)
    .join('');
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
      <div class="quiet-banner">
        <strong>暂未读取到快照数据（data/snapshot.json）</strong>
        <p>${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}

// ---------- Render All ----------
function renderAll() {
  if (!state.snapshot) return;
  renderHeroAndPlayerBar();
  renderHeroDeck();
  renderVibrantBlocks();
  renderAlertFeed();
  renderHlRadar();
  renderRecentTracklist();
  renderBinanceAlbums();
  renderEarlyMinerPanel();
  renderWatchlistTable();
  renderHyperliquidDesk();
}

function renderHeroAndPlayerBar() {
  const { meta, prices, sourceHealth, highlights, addresses, earlyMinerScan } = state.snapshot;

  $('#heroStatusText').textContent = `${meta.healthyAddresses} / ${meta.totalAddresses} 已核验地址实时在线 · 更新于 ${meta.updatedAtUtc8}`;
  $('#totalUsd').textContent = fmtUsd(meta.totalTrackedUsd);
  $('#binanceNewBtc').textContent = `${fmtNum(highlights.binanceNewCold.totalBtc, 0)} BTC`;
  $('#healthRatio').textContent = `${meta.healthyAddresses} / ${meta.totalAddresses}`;
  $('#updatedAt').textContent = `最近同步 ${meta.updatedAtUtc8} UTC+8`;
  $('#tipHeightBadge').textContent = earlyMinerScan?.latestTipHeight
    ? `BTC Tip #${fmtNum(earlyMinerScan.latestTipHeight, 0)}`
    : 'BTC Tip --';

  $('#binanceNewStatus').textContent = highlights.binanceNewCold.anyOutflowDetected
    ? '检测到转出异动！'
    : '币安新8库 · 0 转出';

  const hlWallets = addresses.filter((a) => a.isHyperliquid);
  const effLev =
    highlights.hyperliquidTotalEquityUsd > 0
      ? (highlights.hyperliquidTotalNotionalUsd / highlights.hyperliquidTotalEquityUsd).toFixed(1)
      : '0.0';
  $('#hlLevBadge').textContent = `HL ${effLev}x · ${fmtUsd(highlights.hyperliquidTotalNotionalUsd)}`;

  // Bottom player bar prices & health
  $('#priceBtc').textContent = prices?.BTC ? `$${fmtNum(prices.BTC, 0)}` : '--';
  $('#priceEth').textContent = prices?.ETH ? `$${fmtNum(prices.ETH, 0)}` : '--';
  $('#priceSol').textContent = prices?.SOL ? `$${fmtNum(prices.SOL, 2)}` : '--';

  const sources = [
    ['Mempool', sourceHealth.btc],
    ['Blockscout', sourceHealth.eth],
    ['Hyperliquid', sourceHealth.hyperliquid],
    ['Solana RPC', sourceHealth.sol],
  ];
  $('#sourceHealth').innerHTML = sources
    .map(([name, info]) => `<span class="pb-src ${info?.ok !== false ? 'ok' : 'err'}">${name}</span>`)
    .join('');

  $('#countHigh').textContent = state.alerts.filter((a) => a.severity === 'high').length;
  $('#countMed').textContent = state.alerts.filter((a) => a.severity === 'medium').length;
  $('#countInfo').textContent = state.alerts.filter((a) => a.severity === 'info').length;
  $('#baselineNotice').textContent = meta.isBaselineRun
    ? `基线已建立 · ${(meta.durationMs / 1000).toFixed(1)}s`
    : `自动去重中 · ${(meta.durationMs / 1000).toFixed(1)}s`;
}

function renderHeroDeck() {
  const { prices, addresses } = state.snapshot;
  const cover = $('#deckCover');
  const fill = $('#deckProgressFill');
  const eyebrow = $('#deckEyebrow');

  if (state.activeDeck === 'tornado') {
    const tc = addresses.find((a) => a.addressKey === '0xa160cdab225685da1d56aa342ad8841c3b53f291');
    const baseMatch = (tc?.verified_onchain || '').match(/余额\s*([\d,\.]+)\s*ETH/);
    const baseEth = baseMatch ? Number(baseMatch[1].replace(/,/g, '')) : 259700;
    const currEth = Number(tc?.balance ?? 251000);
    const outEth = Math.max(0, Math.round(baseEth - currEth));
    const outUsd = outEth * Number(prices?.ETH || 0);
    const notesCount = Math.round(outEth / 100);

    cover.className = 'album-cover risk-mode';
    fill.className = 'progress-fill danger';
    fill.style.width = `${Math.min(100, Math.max(25, Math.round((outEth / 10000) * 100)))}%`;
    eyebrow.className = 'eyebrow-accent';
    eyebrow.textContent = 'TOP SIGNAL #1 · HIGH ALERT';
    $('#deckTag').textContent = 'TORNADO 100 ETH';
    $('#deckHeroNum').textContent = outEth > 0 ? `-${fmtNum(outEth, 0)} ETH` : `${fmtNum(currEth, 0)} ETH`;
    $('#deckHeroSub').textContent = outEth > 0 ? `≈ ${fmtUsd(outUsd)}` : `余 ${fmtUsd(tc?.usdValue)}`;
    $('#deckTitle').textContent = 'Tornado Cash 100 ETH 池持续失血';
    $('#deckDesc').textContent =
      outEth > 0
        ? `余额由 ${fmtNum(baseEth, 0)} 降至 ${fmtNum(currEth, 0)} ETH（净流出 ${fmtNum(outEth, 0)} ETH / 约 ${notesCount} 笔），已超 ≥5,000 ETH 高危线，BN254 警告后撤出潮持续。`
        : `当前池内余额 ${fmtNum(currEth, 0)} ETH，持续监控 24h 流出 ≥5,000 ETH 高危线。`;
    $('#deckMetaPills').innerHTML = `<span>余 ${fmtNum(currEth, 0)} ETH</span><span>超 5,000 ETH 阈值</span><span>0xA160…f291</span>`;
  } else if (state.activeDeck === 'uxlink') {
    const uxWallets = addresses.filter((a) => a.isHyperliquid && a.label_cn.includes('UXLINK'));
    const eq = uxWallets.reduce((s, a) => s + Number(a.hyperliquid?.accountValue || 0), 0);
    const ntl = uxWallets.reduce((s, a) => s + Number(a.hyperliquid?.totalNtlPos || 0), 0);
    const allPos = uxWallets.flatMap((a) => a.hyperliquid?.positions || []);
    const pnl = allPos.reduce((s, p) => s + Number(p.unrealizedPnl || 0), 0);
    const liqs = allPos.map((p) => p.liquidationPx).filter(Boolean);
    const minLiq = liqs.length ? Math.min(...liqs) : null;
    const maxLiq = liqs.length ? Math.max(...liqs) : null;
    const dists = allPos.map((p) => liqDistancePct(p)).filter((d) => d !== null);
    const minDist = dists.length ? Math.min(...dists) : null;

    cover.className = 'album-cover hl-mode';
    fill.className = 'progress-fill danger';
    fill.style.width = `${minDist !== null ? Math.max(20, Math.min(96, Math.round(100 - minDist * 1.5))) : 82}%`;
    eyebrow.className = 'eyebrow-accent';
    eyebrow.textContent = 'TOP SIGNAL #2 · LIQUIDATION RISK';
    $('#deckTag').textContent = 'UXLINK 4 WALLETS';
    $('#deckHeroNum').textContent = fmtUsd(ntl);
    $('#deckHeroSub').textContent = `PnL ${fmtUsd(pnl, true)}`;
    $('#deckTitle').textContent = 'UXLINK 黑客 4 钱包逼近强平带';
    $('#deckDesc').textContent = `4 个同源账户扛着 ${fmtUsd(ntl)}（15x–20x）ETH 多单，合计浮亏 ${fmtUsd(pnl, true)}；强平集中在 $${fmtNum(minLiq, 1)}–$${fmtNum(maxLiq, 1)}，最近距强平仅 ${minDist !== null ? `${minDist.toFixed(1)}%` : '--'}。`;
    $('#deckMetaPills').innerHTML = `<span>权益 ${fmtUsd(eq)}</span><span>距强平 ${minDist !== null ? `${minDist.toFixed(1)}%` : '--'}</span><span>强平 $${fmtNum(minLiq, 0)}–$${fmtNum(maxLiq, 0)}</span>`;
  } else {
    const tether = addresses.find((a) => a.addressKey === '0x5754284f345afc66a98fbb0a0afe71e0f007b949');
    const outTxs = (tether?.recentTxs || []).filter((t) => t.direction === 'out' && t.asset === 'USDT');
    const totalOut = outTxs.reduce((s, t) => s + Number(t.amount || 0), 0);
    const latestTx = outTxs[0];
    const bigHits = outTxs.filter((t) => Number(t.amount || 0) >= 100_000_000).length;

    cover.className = 'album-cover';
    fill.className = 'progress-fill warn';
    fill.style.width = `${Math.min(100, Math.max(30, Math.round((totalOut / 400_000_000) * 100)))}%`;
    eyebrow.className = 'eyebrow-green';
    eyebrow.textContent = 'TOP SIGNAL #3 · LIQUIDITY FLOW';
    $('#deckTag').textContent = 'TETHER TREASURY';
    $('#deckHeroNum').textContent = `${(totalOut / 1e8).toFixed(2)} 亿 USDT`;
    $('#deckHeroSub').textContent = latestTx ? `最新 ${(latestTx.amount / 1e8).toFixed(1)} 亿` : 'Bitfinex 冷库';
    $('#deckTitle').textContent = `Tether Treasury 连续转出 ${(totalOut / 1e8).toFixed(1)} 亿 USDT`;
    $('#deckDesc').textContent = `12 小时内分批转出 2 亿、2,000 万与 1 亿 USDT（最新 ${latestTx ? fmtTimeUtc8(latestTx.timestampMs) : '--'} 转向 0x7713…35ec），${bigHits} 次命中 ≥1 亿阈值，流动性持续释放。`;
    $('#deckMetaPills').innerHTML = `<span>${bigHits} 次 ≥1 亿</span><span>最新 ${latestTx ? fmtTimeUtc8(latestTx.timestampMs) : '--'}</span><span>0x5754…B949</span>`;
  }
}

function renderVibrantBlocks() {
  const { highlights, addresses, earlyMinerScan } = state.snapshot;

  const govBtc = addresses
    .filter((a) => a.category === '政府/执法')
    .reduce((s, a) => s + Number(a.balance || 0), 0);
  const hackUsd = addresses
    .filter((a) => a.category === '黑客/被盗')
    .reduce((s, a) => s + Number(a.usdValue || 0), 0);
  const minerBtc = addresses
    .filter((a) => a.category === '早期矿工/休眠')
    .reduce((s, a) => s + Number(a.balance || 0), 0);
  const whaleUsd = addresses
    .filter((a) => a.category === '巨鲸/聪明钱')
    .reduce((s, a) => s + Number(a.usdValue || 0), 0);

  const hlWallets = addresses.filter((a) => a.isHyperliquid);
  const totalHlPnl = hlWallets.reduce(
    (s, a) => s + (a.hyperliquid?.positions || []).reduce((ps, p) => ps + Number(p.unrealizedPnl || 0), 0),
    0
  );

  $('#blkBinanceBtc').textContent = `${fmtNum(highlights.binanceNewCold.totalBtc, 2)} BTC`;
  $('#blkBinanceSub').textContent = `≈ ${fmtUsd(highlights.binanceNewCold.totalUsd)} · 8 个推断地址 0 转出`;
  $('#blkHlNotional').textContent = fmtUsd(highlights.hyperliquidTotalNotionalUsd);
  $('#blkHlSub').textContent = `权益 ${fmtUsd(highlights.hyperliquidTotalEquityUsd)} · 未实现盈亏 ${fmtUsd(totalHlPnl, true)}`;
  $('#blkGovBtc').textContent = `${fmtNum(govBtc, 0)} BTC`;
  $('#blkHackUsd').textContent = fmtUsd(hackUsd);
  $('#blkMinerBtc').textContent = `${fmtNum(minerBtc, 0)} BTC`;
  $('#blkMinerSub').textContent = `2010 沉睡 2 地址 + 已扫区块 #${earlyMinerScan?.latestTipHeight || '--'}`;
  $('#blkWhaleUsd').textContent = fmtUsd(whaleUsd);
}

function renderAlertFeed() {
  const container = $('#alertFeed');
  const filtered =
    state.alertSev === 'all'
      ? state.alerts
      : state.alerts.filter((a) => a.severity === state.alertSev);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="quiet-banner">
        <strong>当前无未读异动告警 · 少而准模式运行中</strong>
        <p>已对 53 个地址完成首轮链上基线采集。仅当触发第 3 节阈值（如币安新冷钱包转出、政府/黑客动用、2010 沉睡苏醒、Hyperliquid 变动 ≥$5M）时推送告警。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .slice(0, 25)
    .map((a) => {
      const cls = a.severity === 'high' ? 'sev-high' : a.severity === 'medium' ? 'sev-med' : 'sev-info';
      return `
        <article class="alert-card ${escapeHtml(a.severity)}">
          <div class="panel-head" style="margin-bottom:6px">
            <strong style="font-size:14px">${escapeHtml(a.headline)}</strong>
            <span class="sev-chip ${cls}">${escapeHtml(a.level)}</span>
          </div>
          <div class="track-sub mono" style="margin-bottom:6px">
            ${escapeHtml(a.timestampUtc8 || '')} UTC+8 · ${escapeHtml(a.chain)} · ${fmtNum(a.amount, 4)} ${escapeHtml(a.asset)} (${fmtUsd(a.usdValue)})
          </div>
          <p style="margin:0 0 8px;font-size:12.5px;color:var(--color-text-muted)">${escapeHtml(a.why_watch || '')}</p>
          <div class="pill-filters">
            ${a.explorerLink ? `<a class="p-filter" href="${escapeHtml(a.explorerLink)}" target="_blank" rel="noopener">交易详情 ↗</a>` : ''}
            ${a.arkmLink ? `<a class="p-filter" href="${escapeHtml(a.arkmLink)}" target="_blank" rel="noopener">Arkham ↗</a>` : ''}
            <button class="p-filter copy-alert-btn" data-msg="${escapeHtml(a.message)}">复制中文告警</button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.copy-alert-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.msg || '');
      showToast('已复制标准中文告警');
    });
  });
}

function renderHlRadar() {
  const hlList = state.snapshot.addresses.filter((a) => a.isHyperliquid);
  const rows = [];

  for (const a of hlList) {
    for (const p of a.hyperliquid?.positions || []) {
      const dist = liqDistancePct(p);
      const fillPct = dist !== null ? Math.max(8, Math.min(100, 100 - dist * 1.8)) : 20;
      const fillCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : '';
      const shortLabel = a.label_cn.replace(/（.*）/, '').replace('关联 Hyperliquid ', ' ');

      rows.push(`
        <div class="radar-row">
          <div class="radar-top">
            <div>
              <span class="sev-chip ${p.side === 'LONG' ? 'sev-info' : 'sev-high'}">${p.side}</span>
              <strong class="mono" style="margin-left:6px">${escapeHtml(p.coin)} ${escapeHtml(p.leverage)}</strong>
              <span class="c-muted" style="margin-left:6px">${escapeHtml(shortLabel)}</span>
            </div>
            <span class="mono ${p.unrealizedPnl >= 0 ? 'c-green' : 'c-pink'}">
              ${fmtUsd(p.positionValue)} (${fmtUsd(p.unrealizedPnl, true)})
            </span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill ${fillCls}" style="width:${fillPct.toFixed(0)}%"></div>
          </div>
          <div class="radar-foot mono">
            <span>开仓 $${fmtNum(p.entryPx, 2)} · 强平 ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 1)}` : '--'}</span>
            <span class="${fillCls === 'danger' ? 'c-pink' : fillCls === 'warn' ? 'c-amber' : 'c-green'}">
              ${dist !== null ? `距强平 ${dist.toFixed(1)}%` : '--'}
            </span>
          </div>
        </div>
      `);
    }
  }

  $('#hlRadarBody').innerHTML = rows.length ? rows.join('') : '<div class="c-muted">暂无持仓</div>';
}

function renderRecentTracklist() {
  const rows = state.snapshot.addresses
    .filter((a) => a.recentTxs && a.recentTxs.length > 0)
    .map((a) => ({ addr: a, tx: a.recentTxs[0] }))
    .sort((x, y) => (y.tx.timestampMs || 0) - (x.tx.timestampMs || 0))
    .slice(0, 12);

  $('#activityCountTag').textContent = `TOP ${rows.length}`;
  $('#recentTracklist').innerHTML = rows
    .map(({ addr, tx }, idx) => {
      const isOut = tx.direction === 'out';
      const isIn = tx.direction === 'in';
      const amtStr =
        tx.amount > 0
          ? `${isOut ? '-' : isIn ? '+' : ''}${fmtNum(tx.amount, tx.asset === 'USDT' || tx.asset === 'USDC' ? 0 : 2)} ${escapeHtml(tx.asset)}`
          : '链上交互';

      return `
        <div class="track-row">
          <span class="track-idx mono">${String(idx + 1).padStart(2, '0')}</span>
          <div class="track-art art-${addr.chain}">${addr.chain}</div>
          <div class="track-meta">
            <div class="track-title">${escapeHtml(addr.label_cn)}</div>
            <div class="track-sub mono">
              ${fmtTimeUtc8(tx.timestampMs)} · ${shortAddr(addr.address)} ·
              <a href="${escapeHtml(txUrl(addr.chain, tx.txid))}" target="_blank" rel="noopener">TX ↗</a>
            </div>
          </div>
          <div class="track-right mono">
            <div class="track-amt ${isOut ? 'c-pink' : isIn ? 'c-green' : ''}">${amtStr}</div>
            <div class="track-usd">${fmtUsd(addr.usdValue)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderBinanceAlbums() {
  const list = state.snapshot.addresses.filter((a) => a.isBinanceNewCold);
  $('#binanceAlbumGrid').innerHTML = list
    .map((a, i) => {
      const name = a.label_cn.replace(/（推断.*）/, '');
      return `
        <article class="music-card">
          <div class="vault-art" style="background:${ALBUM_GRADIENTS[i % ALBUM_GRADIENTS.length]}">
            <span class="mono" style="font-size:11px;opacity:0.85">VAULT #0${i + 1} · 推断</span>
            <div class="vault-art-num mono">${fmtNum(a.balance, 2)} BTC</div>
          </div>
          <div class="vault-card-title">${escapeHtml(name)}</div>
          <div class="vault-card-sub mono">
            ${fmtUsd(a.usdValue)} · tx:${a.txCount ?? '--'} ·
            <a href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">${shortAddr(a.address)} ↗</a>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderEarlyMinerPanel() {
  const scan = state.snapshot.earlyMinerScan || {};
  const blocks = scan.scannedBlocks || [];
  const hits = scan.p2pkHits || [];

  $('#earlyMinerPanel').innerHTML = `
    <div class="miner-row">
      <span class="c-muted">最近扫描区块</span>
      <span class="mono">${blocks.length ? blocks.map((b) => `#${b.height}`).join(', ') : '待运行'}</span>
    </div>
    <div class="miner-row">
      <span class="c-muted">2009–2010 P2PK 命中</span>
      <span class="mono ${hits.length ? 'c-amber' : 'c-green'}">${hits.length ? `${hits.length} 笔命中` : '0 异动'}</span>
    </div>
    <div class="miner-row">
      <span class="c-muted">核验原则</span>
      <span>${escapeHtml(scan.note || '')}</span>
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

  if (state.catFilter !== 'ALL') {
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
  $('#visibleCountText').textContent = `${list.length} / ${state.snapshot.addresses.length} 地址`;

  const tbody = $('#watchlistBody');
  tbody.innerHTML = list
    .map((a) => {
      const isOpen = state.expandedKeys.has(a.addressKey);
      const balCell = a.isStablecoinContract
        ? '<span class="sev-chip sev-dim">事件合约</span>'
        : a.isHyperliquid
        ? `${fmtUsd(a.hyperliquid?.accountValue)}<div class="track-sub">仓位 ${fmtUsd(a.hyperliquid?.totalNtlPos)}</div>`
        : `${fmtNum(a.balance, 2)} ${a.chain}`;

      const txsHtml =
        (a.recentTxs || []).length > 0
          ? a.recentTxs
              .slice(0, 4)
              .map(
                (tx) => `
              <div class="tx-mini">
                <span class="${tx.direction === 'out' ? 'c-pink' : tx.direction === 'in' ? 'c-green' : ''}">
                  ${tx.direction === 'out' ? '转出' : tx.direction === 'in' ? '转入' : tx.direction} ${fmtNum(tx.amount, 2)} ${escapeHtml(tx.asset)}
                </span>
                <a href="${escapeHtml(txUrl(a.chain, tx.txid))}" target="_blank" rel="noopener">${fmtTimeUtc8(tx.timestampMs)} ↗</a>
              </div>`
              )
              .join('')
          : '<div class="c-muted" style="font-size:12px">暂无近期大额流水</div>';

      return `
        <tr class="main-row" data-key="${escapeHtml(a.addressKey)}">
          <td class="mono c-muted">${String(a.index).padStart(2, '0')}</td>
          <td><div class="track-art art-${a.chain}" style="width:32px;height:24px;font-size:10px">${a.chain}</div></td>
          <td>
            <div style="font-weight:600">
              ${escapeHtml(a.label_cn)}
              ${a.isInferred ? '<span class="sev-chip sev-med" style="margin-left:5px;font-size:10px">推断</span>' : ''}
            </div>
            <div class="addr-line">
              <span>${shortAddr(a.address)}</span>
              <button class="copy-btn" data-copy="${escapeHtml(a.address)}" title="复制地址">复制</button>
              ${a.publicTag ? `<span>· ${escapeHtml(a.publicTag)}</span>` : ''}
            </div>
          </td>
          <td><span class="sev-chip ${catChipClass(a.category)}">${escapeHtml(a.category)}</span></td>
          <td class="num">${balCell}</td>
          <td class="num">${a.isStablecoinContract ? '--' : fmtUsd(a.usdValue)}</td>
          <td style="max-width:220px;font-size:12px;color:var(--color-text-muted)">${escapeHtml(a.suggested_alert_threshold)}</td>
          <td class="mono c-muted" style="font-size:12px">${fmtTimeUtc8(a.lastActiveMs)}</td>
          <td class="num"><button class="p-filter live-refresh-btn" data-key="${escapeHtml(a.addressKey)}">实时查</button></td>
        </tr>
        <tr class="detail-row ${isOpen ? 'open' : ''}" data-detail-for="${escapeHtml(a.addressKey)}">
          <td colspan="9">
            <div class="detail-grid">
              <div>
                <div class="eyebrow-green" style="margin-bottom:6px">监控原因与公开核验</div>
                <p style="margin:0 0 8px;color:#e5e5e5">${escapeHtml(a.why_watch)}</p>
                <div class="mono c-muted" style="font-size:11.5px;word-break:break-all">地址：${escapeHtml(a.address)}</div>
                <div class="c-muted" style="font-size:11.5px;margin:4px 0 10px">核验：${escapeHtml(a.verified_onchain)}</div>
                <div class="pill-filters">
                  <a class="p-filter" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">区块浏览器 ↗</a>
                  <a class="p-filter" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">Arkham ↗</a>
                  ${(a.sources || [])
                    .map((s, idx) => `<a class="p-filter" href="${escapeHtml(s)}" target="_blank" rel="noopener">来源 ${idx + 1} ↗</a>`)
                    .join('')}
                </div>
              </div>
              <div>
                <div class="eyebrow-green" style="margin-bottom:6px">近期链上记录</div>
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
    <div class="hl-sum-card"><span>总账户权益</span><b>${fmtUsd(totalEq)}</b></div>
    <div class="hl-sum-card"><span>总名义仓位</span><b class="c-green">${fmtUsd(totalNtl)}</b></div>
    <div class="hl-sum-card"><span>合计未实现盈亏</span><b class="${totalPnl >= 0 ? 'c-green' : 'c-pink'}">${fmtUsd(totalPnl, true)}</b></div>
    <div class="hl-sum-card"><span>可提现保证金</span><b>${fmtUsd(totalWithdrawable)}</b></div>
  `;

  $('#hlCardsGrid').innerHTML = hlList
    .map((a, idx) => {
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
                const fillCls = dist !== null && dist < 20 ? 'danger' : dist !== null && dist < 35 ? 'warn' : '';
                return `
                  <div class="radar-row">
                    <div class="radar-top">
                      <div>
                        <span class="sev-chip ${p.side === 'LONG' ? 'sev-info' : 'sev-high'}">${p.side}</span>
                        <strong class="mono" style="margin-left:6px">${escapeHtml(p.coin)}</strong>
                        <span class="c-muted">${escapeHtml(p.leverage)}</span>
                      </div>
                      <span class="mono ${p.unrealizedPnl >= 0 ? 'c-green' : 'c-pink'}">
                        ${fmtUsd(p.positionValue)} · ${fmtUsd(p.unrealizedPnl, true)}
                      </span>
                    </div>
                    <div class="progress-bar">
                      <div class="progress-fill ${fillCls}" style="width:${fillPct.toFixed(0)}%"></div>
                    </div>
                    <div class="radar-foot mono">
                      <span>开仓 $${fmtNum(p.entryPx, 2)} · 强平 ${p.liquidationPx ? `$${fmtNum(p.liquidationPx, 2)}` : '--'}</span>
                      <span class="${fillCls === 'danger' ? 'c-pink' : fillCls === 'warn' ? 'c-amber' : 'c-green'}">
                        ${dist !== null ? `距强平 ${dist.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                  </div>
                `;
              })
              .join('')
          : '<div class="c-muted">当前无持仓</div>';

      return `
        <article class="hl-card ${idx === 0 ? 'featured' : ''}">
          <div class="panel-head" style="margin-bottom:0">
            <div>
              <strong style="font-size:15px">${escapeHtml(a.label_cn)}</strong>
              <div class="addr-line">
                <span>${shortAddr(a.address)}</span>
                <button class="copy-btn" data-copy="${escapeHtml(a.address)}">复制</button>
              </div>
            </div>
            <span class="sev-chip ${catChipClass(a.category)}">${escapeHtml(a.category)}</span>
          </div>

          <div class="hl-kpis">
            <div><span>权益</span><b>${fmtUsd(hl?.accountValue)}</b></div>
            <div><span>名义仓位</span><b class="c-green">${fmtUsd(hl?.totalNtlPos)}</b></div>
            <div><span>实际杠杆</span><b>${acctLev}x</b></div>
            <div><span>未实现盈亏</span><b class="${acctPnl >= 0 ? 'c-green' : 'c-pink'}">${fmtUsd(acctPnl, true)}</b></div>
          </div>

          ${posHtml}

          <div class="pill-filters">
            <a class="p-filter" href="https://hypurrscan.io/address/${escapeHtml(a.address)}" target="_blank" rel="noopener">Hypurrscan ↗</a>
            <a class="p-filter" href="${escapeHtml(a.arkmUrl)}" target="_blank" rel="noopener">Arkham ↗</a>
            <a class="p-filter" href="${escapeHtml(a.explorerUrl)}" target="_blank" rel="noopener">Etherscan ↗</a>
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

// ---------- Single-Address Live Browser Refresh ----------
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
  $$('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  $$('.view').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initEvents() {
  $$('.nav-link').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  $('#reloadDataBtn').addEventListener('click', () => loadData(true));
  $('#heroGoWatchlist').addEventListener('click', () => switchTab('watchlist'));
  $('#heroGoHl').addEventListener('click', () => switchTab('hyperliquid'));
  $('#jumpHlBtn').addEventListener('click', () => switchTab('hyperliquid'));

  // Hero Player Deck switcher
  $$('.deck-switch').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeDeck = btn.dataset.deck;
      $$('.deck-switch').forEach((b) => b.classList.toggle('active', b === btn));
      renderHeroDeck();
    });
  });

  $('#deckActionBtn').addEventListener('click', () => {
    if (state.activeDeck === 'uxlink') {
      switchTab('hyperliquid');
    } else if (state.activeDeck === 'tornado') {
      state.chainFilter = 'ETH';
      state.catFilter = '黑客/被盗';
      state.expandedKeys.add('0xa160cdab225685da1d56aa342ad8841c3b53f291');
      syncFilterPills();
      switchTab('watchlist');
      renderWatchlistTable();
    } else {
      state.chainFilter = 'ETH';
      state.catFilter = '稳定币/托管';
      state.expandedKeys.add('0x5754284f345afc66a98fbb0a0afe71e0f007b949');
      syncFilterPills();
      switchTab('watchlist');
      renderWatchlistTable();
    }
  });

  // Vibrant Block Cards quick filters
  $$('.block-card.clickable').forEach((card) => {
    card.addEventListener('click', () => {
      const qf = card.dataset.quickFilter || '';
      if (qf === 'chain:HYPERLIQUID') {
        switchTab('hyperliquid');
        return;
      }
      state.chainFilter = 'ALL';
      state.catFilter = qf.startsWith('category:') ? qf.slice('category:'.length) : 'ALL';
      syncFilterPills();
      switchTab('watchlist');
      renderWatchlistTable();
    });
  });

  $$('#alertSevFilters .p-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.alertSev = btn.dataset.sev;
      $$('#alertSevFilters .p-filter').forEach((b) => b.classList.toggle('active', b === btn));
      renderAlertFeed();
    });
  });

  $$('#chainFilters .p-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chainFilter = btn.dataset.chain;
      syncFilterPills();
      renderWatchlistTable();
    });
  });

  $$('#categoryFilters .p-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catFilter = btn.dataset.cat;
      syncFilterPills();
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

  $('#refreshAllHlBtn').addEventListener('click', async () => {
    if (!state.snapshot) return;
    const btn = $('#refreshAllHlBtn');
    btn.disabled = true;
    btn.textContent = '刷新中…';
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
      showToast('已实时刷新 5 个 Hyperliquid 账户');
    } catch (err) {
      showToast(`刷新失败：${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '浏览器实时刷新 5 账户';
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

function syncFilterPills() {
  $$('#chainFilters .p-filter').forEach((b) => b.classList.toggle('active', b.dataset.chain === state.chainFilter));
  $$('#categoryFilters .p-filter').forEach((b) => b.classList.toggle('active', b.dataset.cat === state.catFilter));
}

renderStaticWaveform();
updateClock();
setInterval(updateClock, 1000);
initEvents();
loadData(false);

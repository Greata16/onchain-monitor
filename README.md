# 链上异动监控台（OnChain Watch）

基于 [`rules/onchain-monitoring-rules.md`](./rules/onchain-monitoring-rules.md) 与 [`data/smart-money-watchlist.csv`](./data/smart-money-watchlist.csv) 构建的多链异动监控引擎与静态网页看板（零外部依赖，Node.js 20+ 原生运行）。

- **在线看板**：https://greata16.github.io/onchain-monitor/
- **联动早期矿工看板**：https://greata16.github.io/crypto-news/

## 核心能力
- **严格清单治理**：只监控 `data/smart-money-watchlist.csv` 中已核验、有公开来源的 53 个地址（BTC 30 / ETH 22 / SOL 1，含 5 个 Hyperliquid 账户），绝不编造地址。
- **免费优先多链抓取**：
  - **BTC**：`mempool.space`（间隔 ≥0.55s + 指数退避 + `blockstream.info` 自动备用），支持最新区块 P2PK（2009–2010 早期矿工区块奖励）扫描。
  - **ETH / 稳定币**：`eth.blockscout.com` V2（原生 ETH、USDT/USDC 持仓、USDT/USDC 合约增发/销毁事件）。
  - **Hyperliquid**：`api.hyperliquid.xyz/info`（实时仓位、杠杆、未实现盈亏、强平价与成交）。
  - **Solana**：`solana-rpc.publicnode.com`（含主网备用 RPC）。
- **降噪与去重**：首次运行仅建立基线不误报；按 `链:txid:地址` 去重；同交易多地址合并、30 分钟同地址合并；币安新冷钱包内部调仓自动降级为 🟢 信息；标准第 8 节中文告警模板。
- **零成本自动刷新**：GitHub Actions 每 15 分钟自动抓取并更新 `data/snapshot.json`、`data/alerts.json`、`data/state.json`、`data/seen.json` 到 `main` 分支，GitHub Pages 自动生效。
- **浏览器端单点实时查**：看板里支持对任意单个地址或 5 个 Hyperliquid 账户一键直连公开 API 实时刷新。

## 启用 GitHub Pages（只需一次）
1. 打开仓库 **Settings → Pages**。
2. **Source** 选择 **Deploy from a branch**。
3. **Branch** 选择 **`main`**、目录选择 **`/ (root)`**，点 **Save**。
4. 等待 1 分钟即可访问 https://greata16.github.io/onchain-monitor/ 。

## 可选：开启告警推送（Telegram / 飞书 / Discord）
在仓库 **Settings → Secrets and variables → Actions** 中按需添加以下 Secrets（不配则仅更新网页看板）：
- Telegram：`TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`
- 飞书机器人：`FEISHU_WEBHOOK_URL`
- Discord Webhook：`DISCORD_WEBHOOK_URL`
- 通用 Webhook：`WEBHOOK_URL`

## 本地运行
```bash
# 校验 53 个地址 CSV 完整性
npm run test:csv

# 抓取最新链上快照 + 扫最新 BTC 区块
npm run monitor:scan-blocks

# 启动本地网页预览（默认 http://127.0.0.1:4173）
npm run serve
```

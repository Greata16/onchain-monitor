# 链上异动监控规则（交给其他 AI Agent 执行）

生成时间：2026-12-07（UTC+8）。本文件自包含：执行者不需要任何对话上下文。

## 1. 目标
监控一批**有公开来源、已核验存在**的链上地址，发现"大额、休眠复活、官方/政府/黑客钱包异动"时，按第 8 节模板推送中文告警。重点背景：本周"AI/量子密码恐慌"、币安把约 340,526 BTC 迁入 8 个新 bc1q 冷钱包、2009–2010 年早期矿工钱包大量苏醒。使用者是做空投/积分、跑交易机器人、维护早期矿工看板（https://greata16.github.io/crypto-news/）的人，要的是**少而准**的提醒，不是流水账。

**铁律：绝不编造或猜测地址。** 只监控本文清单（`smart-money-watchlist.csv`）里的地址；新增地址必须能给出来源链接（见第 10 节）。

## 2. 清单
- 完整文件：`data/smart-money-watchlist.csv`（列：chain, address, label_cn, category, why_watch, suggested_alert_threshold, source_url, verified_onchain）。每个地址的来源链接和核验余额在 CSV 里。
- 共 53 个地址（BTC 30 / ETH 22 / SOL 1）。内嵌表如下：

| # | 链 | 地址 | 标签 | 类别 | 告警阈值 |
|---|---|---|---|---|---|
| 1 | BTC | `bc1qnpzv8j5q0m05s8axksa8z56mgr8h4crgpqz5mc` | 币安新冷钱包1（推断，约66,000 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 2 | BTC | `bc1qa48crqszqflx93ytzhwwr5lnkkjzaq9qg37mdd` | 币安新冷钱包2（推断，约47,582 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 3 | BTC | `bc1qthemhrvrfjprg8jgnph2pxvxl2phkznf3t77ph` | 币安新冷钱包3（推断，约44,000 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 4 | BTC | `bc1q70wy90qqr4vh5js7mkull8t27uagvdhxvmaejh` | 币安新冷钱包4（推断，约44,000 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 5 | BTC | `bc1qhauqjz4wae4tr4f52pjze5fwsfvq44lm4ajr8y` | 币安新冷钱包5（推断，约40,000 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 6 | BTC | `bc1qjvwl8s36vpd22m7sxjfg7pencmfatspst4tpe5` | 币安新冷钱包6（推断，约38,000 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 7 | BTC | `bc1q3rmpl50ppalxsd7szg6w3wyu00s6e0c0wme6mz` | 币安新冷钱包7（推断，约37,927 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 8 | BTC | `bc1qufj6y9n2l7r738n53gydte9j65qar6ja06m33m` | 币安新冷钱包8（推断，约23,017 BTC） | Binance新冷钱包 | 任意转出；或单笔≥100 BTC 转入交易所 |
| 9 | BTC | `34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo` | 币安旧冷钱包（最大已暴露公钥冷钱包，已迁移） | 交易所冷钱包 | 任意入金或转出 |
| 10 | BTC | `3M219KR5vEneNb47ewrPfWyb5jQ2DjxRP6` | 币安冷钱包 (BitInfoCharts标注 Binance-coldwallet) | 交易所冷钱包 | 单笔≥500 BTC 或 24h净变动≥2,000 BTC |
| 11 | BTC | `1PJiGp2yDLvUgqeBsuZVCBADArNsk6XEiw` | 币安冷钱包 (Binance-coldwallet) | 交易所冷钱包 | 单笔≥500 BTC |
| 12 | BTC | `bc1q7t9fxfaakmtk8pj7tdxjvwsng6y9x76czuaf5h` | 币安冷钱包 (Binance-coldwallet) | 交易所冷钱包 | 单笔≥300 BTC |
| 13 | BTC | `3LYJfcfHPXYJreMsASk2jkn69LWEYKzexb` | 币安 BTCB 储备 (Binance-BTCB-Reserve) | 交易所冷钱包 | 任意转出≥100 BTC |
| 14 | BTC | `bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2` | Robinhood 冷钱包 | 交易所冷钱包 | 单笔≥500 BTC |
| 15 | BTC | `3JZq4atUahhuA9rLhXLMhhTo133J9rF97j` | Bitfinex 冷钱包 (Bitfinex-coldwallet) | 交易所冷钱包 | 单笔≥300 BTC |
| 16 | BTC | `3MgEAFWu1HKSnZ5ZsC8qf61ZW18xrP5pgd` | OKX 钱包 (标注 OKEx) | 交易所冷钱包 | 单笔≥300 BTC |
| 17 | BTC | `1CY7fykRLWXeSbKB885Kr4KjQxmDdvW923` | OKX 钱包 | 交易所冷钱包 | 任意转出 |
| 18 | BTC | `bc1qr4dl5wa7kl8yu792dceg9z5knl2gkn220lk7a9` | Crypto.com 冷钱包 | 交易所冷钱包 | 单笔≥300 BTC |
| 19 | BTC | `bc1qchctnvmdva5z9vrpxkkxck64v7nmzdtyxsrq64` | BitMEX 钱包 | 交易所冷钱包 | 单笔≥200 BTC |
| 20 | BTC | `162bzZT2hJfv5Gm3ZmWfWfHJjCtMD6rHhw` | Gate.io 冷钱包 | 交易所冷钱包 | 单笔≥200 BTC |
| 21 | BTC | `bc1q32lyrhp9zpww22phqjwwmelta0c8a5q990ghs6` | Ceffu 冷钱包（机构托管，原币安托管） | 稳定币/托管 | 单笔≥200 BTC |
| 22 | BTC | `bc1qazcm763858nkj2dj986etajv6wquslv8uxwczt` | Bitfinex 被盗币回收地址 (Bitfinex-Hack-Recovery) | 政府/执法 | 任意转出 |
| 23 | BTC | `bc1qa5wkgaew2dkv56kfvj49j0av5nml45x9ek9hz6` | 丝路案 FBI/美国政府没收 (SilkRoad-FBI-Confiscated) | 政府/执法 | 任意转出 |
| 24 | BTC | `bc1q7ydrtdn8z62xhslqyqtyt38mm4e2c4h3mxjkug` | 英国政府没收 (UK-Gov-Confiscated) | 政府/执法 | 任意转出 |
| 25 | BTC | `bc1q4vxn43l44h30nkluqfxd9eckf45vr2awz38lwa` | 英国政府没收 (UK-Gov-Confiscated) | 政府/执法 | 任意转出 |
| 26 | BTC | `1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF` | Mt.Gox 被盗币地址 (MtGox-Hack) | 黑客/被盗 | 任意转出 |
| 27 | BTC | `1Ay8vMC7R1UbyCCZRVULMV7iQpHSAbguJP` | Mr.100 (BitInfoCharts标注) | 巨鲸/聪明钱 | 单笔≥500 BTC 转出 |
| 28 | BTC | `1JaLcWmap1HnLMTpwWkG1f7Qg1RsQipf5Q` | 7年前8千美元买入的BTC巨鲸 | 巨鲸/聪明钱 | 再有转入交易所≥10 BTC |
| 29 | BTC | `1HLvaTs3zR3oev9ya7Pzp3GB9Gqfg6XYJT` | 2010年起沉睡的大地址（9,260 BTC） | 早期矿工/休眠 | 任意转出 |
| 30 | BTC | `167ZWTT8n6s4ya8cGjqNNQjDwDGY31vmHg` | 2010年起沉睡的大地址（8,999 BTC） | 早期矿工/休眠 | 任意转出 |
| 31 | ETH | `0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8` | 币安冷钱包 (Blockscout标注 Binance: Cold Wallet) | 交易所冷钱包 | 单笔≥5,000 ETH |
| 32 | ETH | `0x47ac0Fb4F2D84898e4D9E7b4DaB3C24507a6D503` | 币安冷钱包 Binance-Peg (含约92亿USDT) | 交易所冷钱包 | 单笔≥5,000 ETH 或 ≥5,000万USDT |
| 33 | ETH | `0xF977814e90dA44bFA03b6295A0616a897441aceC` | 币安热钱包 20 | 交易所冷钱包 | 单笔≥2,000万USDT 或 ≥5,000 ETH |
| 34 | ETH | `0x40B38765696e3d5d8d9d834D8AaD4bB6e418E489` | Robinhood 钱包 1 | 交易所冷钱包 | 单笔≥5,000 ETH |
| 35 | ETH | `0xE92d1A43df510F82C66382592a047d288f85226f` | Bitfinex 冷钱包 | 交易所冷钱包 | 单笔≥5,000 ETH |
| 36 | ETH | `0x9f1799Fb47b1514f453BcEbbC37ecFe883756e83` | Kraken 冷钱包 4 | 交易所冷钱包 | 单笔≥5,000 ETH |
| 37 | ETH | `0xb61a16BDa6D61D9b8AD493BF05962c5b98D1712F` | Deribit（Coinbase Prime 托管） | 稳定币/托管 | 单笔≥3,000 ETH |
| 38 | ETH | `0xAFCD96e580138CFa2332C632E66308eACD45C5dA` | Gemini 冷钱包/存款地址 | 交易所冷钱包 | 单笔≥5,000 ETH |
| 39 | ETH | `0x0E58e8993100F1CBe45376c410F97f4893d9BfCD` | Upbit 热钱包 | 交易所冷钱包 | 单笔≥5,000 ETH |
| 40 | ETH | `0x5754284f345afc66a98fbB0a0Afe71e0F007B949` | Tether Treasury / Bitfinex 冷钱包 (Blockscout标注) | 稳定币/托管 | 单笔≥1亿USDT 转入/转出 |
| 41 | ETH | `0x6C96dE32CEa08842dcc4058c14d3aaAD7Fa41dee` | USDT0 OFT 适配器 (Tether) | 稳定币/托管 | 单笔≥1亿USDT |
| 42 | ETH | `0xdAC17F958D2ee523a2206206994597C13D831ec7` | USDT 合约（监控 Issue/Redeem 事件） | 稳定币/托管 | 单笔增发/销毁≥1亿USDT |
| 43 | ETH | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` | USDC 合约（监控 Mint/Burn 事件） | 稳定币/托管 | 单笔≥1亿USDC |
| 44 | ETH | `0x220866B1A2219f40e72f5c628B65D54268cA3A9D` | Vitalik 相关 Safe 多签 (Blockscout标注 Vb 3) | 巨鲸/聪明钱 | 任意转出≥500 ETH |
| 45 | ETH | `0xA160cdAB225685dA1d56aa342Ad8841c3b53f291` | Tornado Cash 100 ETH 池 | 黑客/被盗 | 24h流出≥5,000 ETH 或单笔异常大额 |
| 46 | ETH | `0xA32C68d367690aA1e2D18a1E43a5f1A491aC604B` | Lido联创 Lomashuk 关联钱包 | 巨鲸/聪明钱 | 单笔≥1,000 stETH/ETH |
| 47 | ETH | `0xD5012982682BC33B86D25aBF371496375Ae2264D` | Lido联创 Lomashuk 关联钱包2 | 巨鲸/聪明钱 | 单笔≥1,000 ETH 或 ≥200万美元稳定币 |
| 48 | ETH | `0x939f95036d2e7b6d7419ec072bf9d967352204d2` | Hyperliquid 巨鲸（累计盈利约4,950万美元） | 巨鲸/聪明钱 | HyperCore 仓位变化≥500万美元或平仓 |
| 49 | ETH | `0x9c6a5b4662C722D2C47F43d6c9813Cb080FFA4ED` | UXLINK 黑客关联 Hyperliquid 钱包1 | 黑客/被盗 | 提现/转出任意金额；仓位变化≥500万美元 |
| 50 | ETH | `0x31b1ecf848443472e34d204a134812d86ab01434` | UXLINK 黑客关联 Hyperliquid 钱包2 | 黑客/被盗 | 提现/转出任意金额；仓位变化≥500万美元 |
| 51 | ETH | `0xde8d9e530b0528ffa7b1190f862536c055dd9524` | UXLINK 黑客关联 Hyperliquid 钱包3 | 黑客/被盗 | 提现/转出任意金额；仓位变化≥500万美元 |
| 52 | ETH | `0xc63a0f0db2c9604283172e83bd035902e0f0a3cd` | UXLINK 黑客关联 Hyperliquid 钱包4 | 黑客/被盗 | 提现/转出任意金额；仓位变化≥500万美元 |
| 53 | SOL | `E3NiM5n6s5CKKWrrhaeVjVSTKscRrysCtZeXnxn6yMgp` | Kyle Samani 关联 Solana 钱包 (dogeftw.sol / kylesamani.sol 之一) | 巨鲸/聪明钱 | 单笔≥50,000 SOL 转入交易所/做市商 |

说明：
- "币安新冷钱包1–8"是**推断**：8 个 12/6 新建地址，合计≈340,526 BTC，与 X/Odaily 报道的 340,525.76 BTC 吻合，且入账交易的输入来自币安旧冷钱包 `34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo` 等地址；但没有币安官方逐地址声明，请在告警里标注"推断"。
- 标签多数来自 BitInfoCharts、Blockscout 公共标签，属第三方标注，可能有误。
- Hyperliquid 钱包（0x939f…、UXLINK 关联 4 个）是 Hyperliquid 账户地址，主要看 Hyperliquid 上的仓位/提现，链上 ETH 余额为 0 是正常的。
- 稳定币合约行（USDT/USDC）监控的是增发/销毁事件，不是余额。

## 3. 告警规则（按类别）
全局：金额按告警触发时的 USD 现价折算；"进出交易所"= 对手方在已标注交易所地址集合内（清单中的交易所地址 + 浏览器/Blockscout 标签含 Exchange/Binance/OKX/Coinbase 等）。

| 类别 | 规则 | 级别 |
|---|---|---|
| 币安新冷钱包（8 个 BTC） | 任意转出（它们刚建成，每笔都算新闻）；或收到非币安来源入金 | 🔴 高 |
| 币安旧冷钱包 34xp4v… | 任意入金或转出 | 🟡 中 |
| 交易所冷钱包（BTC） | 单笔 ≥100 BTC 转入/转出交易所；或 24h 净变动 ≥2,000 BTC | 🟡 中（净变动≥5,000 BTC 为 🔴） |
| 交易所冷钱包（ETH/稳定币） | 单笔 ≥5,000 ETH 或 ≥1,000 万美元稳定币 | 🟡 中 |
| 政府/执法（SilkRoad-FBI、Bitfinex 回收、UK 政府） | **任意**转出，不设下限；任何入金记录为信息 | 🔴 高 |
| Mt.Gox 被盗币地址 1Feex… | **任意**转出 | 🔴 高 |
| 稳定币增发/销毁 | USDT/USDC 单笔 Issue/Mint 或 Redeem/Burn ≥1 亿美元；Tether Treasury 单笔 ≥1 亿 | 🟡 中 |
| 休眠地址（>5 年未动） | **任意金额**转出即告警；若转出目的地为交易所，升 🔴 | 🔴 高 |
| 2009–2010 年矿工区块奖励（P2PK/早期 1 开头地址） | 见第 5 节扫描；单批合计 ≥100 BTC 汇总一条，进交易所 🔴 | 🔴/🟡 |
| 黑客/被盗相关（UXLINK 关联钱包、Tornado Cash 池） | 任意提现/转出；Tornado 池 24h 流出 ≥5,000 ETH | 🔴 高 |
| 巨鲸/聪明钱 | 单笔 ≥1,000 ETH / ≥50 BTC / ≥50,000 SOL 转入交易所或做市商（Wintermute、FalconX、Galaxy、Cumberland 等）；Hyperliquid 仓位变动 ≥500 万美元 | 🟡 中 |
| 新建地址大额接收（可选） | 新地址一次收到 ≥10,000 BTC（可用 BitInfoCharts 前 200 名核对） | 🟡 中 |

## 4. 检查频率
- BTC 地址：每 10 分钟（一个区块）。ETH/稳定币：每 5 分钟。SOL：每 5 分钟。
- 休眠/早期矿工扫描：每个新区块（约 10 分钟）。
- 清单健康检查（地址余额是否仍存在）：每天 1 次。
- 首次运行先只"建立基线"（记录每个地址当前最新 txid/nonce/slot，不发告警），之后只推送新事件。

## 5. 数据源与示例请求（免费优先）
### BTC（免费，无需 key）
- mempool.space（本次已验证可用）
  - 地址余额：`https://mempool.space/api/address/{addr}` → 余额 = chain_stats.funded_txo_sum − chain_stats.spent_txo_sum（单位 sat）
  - 最新交易：`https://mempool.space/api/address/{addr}/txs`（含 vin.prevout 和 vout，可看来源/去向）
  - 内存池未确认：`https://mempool.space/api/address/{addr}/txs/mempool`
  - 区块交易：`https://mempool.space/api/block-height/{h}` 得区块哈希，再 `https://mempool.space/api/block/{hash}/txs/{0,25,50,…}`（每页 25 笔）。
  - **限流**：连续请求会被断连，每次请求间隔 ≥0.5 秒，失败要指数退避。备用：`https://blockstream.info/api/...`（同样的 Esplora 接口，已验证可用）。
- 休眠/早期矿工扫描方法：逐块拉交易，找输入 `vin[].prevout.scriptpubkey_type == "p2pk"`（2009–2010 年挖矿奖励常见）或 prevout 的确认时间 >5 年且金额 ≥1 BTC 的输入；把该交易的输出地址（通常是新 bc1q 地址）记为"矿工新地址"，加入临时观察表，并看它们是否转入交易所。验证"中本聪醒了"类告警：P2PK 输入不等于中本聪，需检查区块高度、去向，再结论（社区已出现误判）。
- Blockchair：`https://api.blockchair.com/bitcoin/dashboards/address/{addr}`，本次测试从本机直接被拉黑（430），需要 API key，不要依赖。
- BitInfoCharts 富豪榜（`https://bitinfocharts.com/top-100-richest-bitcoin-addresses.html` 及 `-2.html`）：用于每天对账（含 7d/30d 净变动与标签），但直接 curl 会 403，需用能渲染的抓取器；也不提供完整的长地址（部分 bc1q 地址被截断，勿用截断地址）。

### ETH / 稳定币
- Blockscout（免费，无需 key，本次已验证）
  - 余额与标签：`https://eth.blockscout.com/api/v2/addresses/{addr}`
  - 交易：`https://eth.blockscout.com/api/v2/addresses/{addr}/transactions`
  - 代币转账：`https://eth.blockscout.com/api/v2/addresses/{addr}/token-transfers?type=ERC-20`
  - 合约事件（USDT Issue/Redeem、USDC Mint/Burn）：`https://eth.blockscout.com/api/v2/addresses/{contract}/logs`；或 token 转账里 from/to 为零地址 `0x0000000000000000000000000000000000000000` 即为 mint/burn。
  - 持仓榜（对账用）：`https://eth.blockscout.com/api/v2/tokens/0xdAC17F958D2ee523a2206206994597C13D831ec7/holders`
- Etherscan V2（免费 key，约 5 次/秒、10 万次/天）：`https://api.etherscan.io/v2/api?chainid=1&module=account&action=txlist&address={addr}&startblock=0&sort=desc&apikey=YOUR_KEY`；代币转账把 action 换成 `tokentx`（v1 接口已废弃，必须用 v2）。
- Arkham（intel.arkm.com）匿名访问被拒（401），需登录/API 申请，只在人工复核时用；免费链接形式 `https://arkm.com/explorer/address/{addr}` 可放进告警方便人工点开。

### Solana
- 公共 RPC（免费，限流）：`POST https://solana-rpc.publicnode.com`，body `{"jsonrpc":"2.0","id":1,"method":"getSignaturesForAddress","params":["{addr}",{"limit":20}]}`；余额用 `getBalance`。
- Helius（免费档需 key）：`https://api.helius.xyz/v0/addresses/{addr}/transactions?api-key=KEY`，解析好的转账更方便。
- Solscan 公共页面可人工看：`https://solscan.io/account/{addr}`；其 Pro API 需付费 key。

### Hyperliquid
- 官方 info 接口（免费，无需 key）：`POST https://api.hyperliquid.xyz/info`，body `{"type":"clearinghouseState","user":"{0x地址}"}` 取仓位；`{"type":"userFills","user":"…"}` 取成交。（本次未实测，接口格式凭经验给出，使用前先验证。）

## 6. 去重与降噪
1. 事件主键：`链 + txid + 地址`；已推送过的主键写入本地 `seen.json`，永不重复推。
2. 同一交易涉及多个监控地址只推一条，写明所有相关地址。
3. 同一地址 30 分钟内的多笔转账合并成一条（给出笔数与总额），再给最大一笔的 txid。
4. 低于阈值的不推；休眠地址例外（任意金额）。
5. 币安新冷钱包的内部调仓（对手方是币安自己的地址）降为 🟢 信息，合并到每日摘要，不单独推。
6. 对 BTC 等待 ≥1 个确认再推高级别告警；0 确认只在金额特别大（≥1,000 BTC）时推"待确认"。
7. 每日 20:00（UTC+8）发一条摘要：当天事件数、最大一笔、清单健康检查结果；当天无事件则发"无异常"一行或不发。
8. 若某数据源连续失败 3 次，发一条"数据源故障"告警，之后 6 小时内不重复。

## 7. 误报检查清单（推送前自检）
- 金额是否按正确精度换算（BTC 1e8 sat；ETH 1e18 wei；USDT/USDC 1e6；SOL 1e9 lamports）？
- 对手方是交易所内部调仓还是真实资金进出？
- 休眠告警：是否真的 >5 年未动（看该地址上一次 spent 时间）？
- 不要把"P2PK 输入"直接说成中本聪，只说"2009–2010 年区块奖励"。

## 8. 告警消息模板（中文）
```
【{级别}】{事件一句话}
时间：{YYYY-MM-DD HH:mm}（UTC+8）
链：{BTC/ETH/SOL}
地址标签：{label_cn}（{地址前6…后4}）
金额：{数量} {币种}（≈ ${USD}）
去向/来源：{对手方标签或"未知新地址"}
为什么重要：{1–2 句，引用 CSV 的 why_watch}
链上查看：{tx 浏览器链接}
（备注：标签来自 {来源}，{是否为推断}）
```
浏览器链接：BTC `https://mempool.space/tx/{txid}`；ETH `https://etherscan.io/tx/{hash}`；SOL `https://solscan.io/tx/{sig}`。

## 9. 增删地址流程
- 新增：必须有来源（Lookonchain/OnchainLens/Whale Alert/Arkham 页面/浏览器标签/官方储备证明/可信新闻），逐字复制地址；用第 5 节接口确认地址存在且有余额或历史；在 CSV 追加一行，填全 8 列，`verified_onchain` 写"yes：来源+余额"；写不出来源就不要加。
- 删除：余额为 0 且连续 90 天无活动，或来源被证伪，则从 CSV 移除并在文件末尾"变更记录"写原因与日期。
- 每周日复核一次：对照 BitInfoCharts 前 200 名，看有没有新出现的大额新地址（如这次币安的 8 个）。
- **本清单没有覆盖的类别**（欢迎补充，但同样必须有来源）：Wintermute/Jump/GSR/Amber 等做市商的地址（X 报道里有 Arkham 链接但没有直接公开地址串）、a16z/Paradigm 等 VC、BlackRock IBIT/Coinbase Prime 托管、Strategy、Circle 金库、不丹/德国政府、Mt.Gox 受托人钱包（本次未能取得可核验来源）。

## 10. 供 X 收集 bot 交叉验证的账号
由单独的 X 收集 bot 盯，**只收集，不做链上查询**；链上 Agent 发现异动后，可对照这些账号是否同时报道，降低误报：
- 链上播报：@lookonchain、@OnchainLens、@whale_alert、@ArkhamIntel（本周报道里出现了前三个；ArkhamIntel 为常见账号，使用前先确认可访问）
- 数据/研究：@KairoResearch 或 Kairo Research（早期矿工转移统计）、Galaxy Research、Alex Thorn（Tether BTC 储备）、@coinbureau、Glassnode
- 官方/大佬：@binance、@cz_binance、@saylor、以太坊基金会博客
- 中文：@PANewsCN、Odaily（@OdailyChina/速递）
- 抓取关键词：`34xp4v`、`Binance cold wallet`、`dormant`/`休眠`、`2009`/`2010 mining reward`、`Tornado Cash`、`UXLINK hacker`、`Mt. Gox`、`USDT mint`/`burn`。
- 用法：X 上出现带地址的新报道 → 交给链上 Agent 按第 9 节核验后再决定是否入清单。

## 11. 变更记录
- 2026-12-07：初版，53 个地址，全部通过 mempool.space / Blockscout / Solana RPC 核验存在。

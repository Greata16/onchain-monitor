from pathlib import Path
import json,html
from datetime import datetime,timedelta,timezone
p=Path('.')
rows=json.loads((p/'baseline.json').read_text())
ok=sum('checked' in r for r in rows)
h=html.escape
parts=['''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>盯链 · 首轮基线</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6f3;color:#182c24;font:16px/1.65 system-ui}main{max-width:1050px;margin:auto;padding:5vw}h1{font-size:clamp(32px,6vw,66px);margin:0}header{border-top:5px solid #146e53;padding:28px 0}input{font:inherit;padding:12px;width:100%;border:1px solid #899d92;border-radius:6px}article{border-bottom:1px solid #c4cec6;padding:18px 0}summary{cursor:pointer}small{color:#4b6156}code{overflow-wrap:anywhere}a{color:#116149}</style><main><header><h1>盯链基线</h1>''',f'<b>{ok} / {len(rows)} 个地址已取得基线</b><p>首次采集仅记录链上位置或仓位。此页为静态快照。</p></header><input aria-label="筛选地址" placeholder="按链、地址或钱包名称搜索" oninput="for(const a of document.querySelectorAll(\'article\'))a.hidden=!a.textContent.toLowerCase().includes(this.value.toLowerCase())">']
for r in rows:
    a=r['address'];chain=r['chain'];status='待补采';value='数据源查询未成功'
    if 'checked' in r:
        status=datetime.fromisoformat(r['checked']).astimezone(timezone(timedelta(hours=8))).strftime('%m-%d %H:%M 北京时间')
        v=r['cursor'];value=('当前无永续仓位' if v==[] else json.dumps(v,ensure_ascii=False)) if isinstance(v,list) else v
    parts.append(f'<article><small>{chain} · {status}</small><details><summary>{h(r["label"])}</summary><code>{a}</code><p>触发条件　{h(r["rule"])}</p><p>基线记录　<code>{h(value)}</code></p></details></article>')
(p/'index.html').write_text(''.join(parts)+'</main></html>')

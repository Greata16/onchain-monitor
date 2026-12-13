import {USDT_CONTRACT,USDC_CONTRACT, ZERO_ADDRESS,formatUtc8,addressExplorerUrl} from './rules-engine.mjs';

// Blockscout V2 supplies opaque continuation parameters. Do not checkpoint a partial read.
export async function pagesUntil(url, since, read) {
  const rows=[], visited=new Set();
  let next=url;
  while(next) {
    if(visited.has(next)) throw Error('Repeated Blockscout page');
    visited.add(next);
    const page=await read(next);
    if (!Array.isArray(page?.items)) throw Error('Invalid Blockscout page');
    let past=false;
    for(const row of page.items) {
      if(row.timestamp==null && row.status==='pending') continue;
      const time=Date.parse(row.timestamp);
      if(!Number.isFinite(time)) throw Error('Missing transaction time');
      if(time<since) past=true;
      else rows.push(row);
    }
    if(past || !page.next_page_params) break;
    const link=new URL(url);
    for(const [key,value] of Object.entries(page.next_page_params)) link.searchParams.set(key,value);
    next=link.href;
  }
  return rows;
}

const hex=n=>'0x'+n.toString(16);
const zero='0x'+'0'.repeat(64);
// Keccak-256 of Transfer(address,address,uint256), Issue(uint256), Redeem(uint256)
const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const issue='0xcb8241adb0c3fdb35b70c24ce35c5eb0c17af7431c99f827d44a445ca624176a';
const redeem='0x702d5967f45f6513a38ffc42d6ba9bf230bd40e8f53b16363c7eb4fd2deb9a44';

export async function supplyEvents(address,previous,rpc) {
  const head=Number(BigInt((await rpc('eth_getBlockByNumber',['finalized',false])).number));
  if (!Number.isSafeInteger(head) || head<1 || head<previous) throw Error('Invalid finalized block');
  const usdt=address===USDT_CONTRACT;
  if (!usdt && address!==USDC_CONTRACT) throw Error('Unknown contract');
  const filters=[[transfer,zero],[transfer,null,zero]];
  if(usdt) filters.push([[issue,redeem]]);
  // On migration overlap the recent finalized range. A fresh installation only establishes baseline.
  const from=previous==null?head+1:Math.max(1,previous+1);
  const end=Math.min(head,from+1999);
  const events=[],times=new Map();
  for(let lo=from;lo<=end;lo+=250) {
    const hi=Math.min(end,lo+249);
    for(const topics of filters) {
      const logs=await rpc('eth_getLogs',[{address,topics,fromBlock:hex(lo),toBlock:hex(hi)}]);
      if(!Array.isArray(logs)) throw Error('Invalid logs');
      for(const log of logs) {
        if(log.removed || !log.transactionHash || !log.blockNumber || !log.data) throw Error('Invalid finalized event');
        const mint=log.topics[0]===issue || log.topics[1]===zero;
        if(!times.has(log.blockNumber)) {
          const block=await rpc('eth_getBlockByNumber',[log.blockNumber,false]);
          times.set(log.blockNumber,Number(BigInt(block.timestamp))*1000);
        }
        const cp=log.topics[mint?2:1];
        events.push({asset:usdt?'USDT':'USDC',txid:log.transactionHash,confirmed:true,
          timestampMs:times.get(log.blockNumber),direction:mint?'mint':'burn',
          counterpartyAddr:cp?'0x'+cp.slice(-40):ZERO_ADDRESS,amount:Number(BigInt(log.data))/1e6});
      }
    }
  }
  events.sort((a,b)=>b.timestampMs-a.timestampMs || b.amount-a.amount);
  return {supplyHeight:end, recentTxs:events, lastTxid:events[0]?.txid,lastActiveMs:events[0]?.timestampMs};
}

export function rollingAlert(item,value,previous,prices,now) {
  const btc=item.chain==='BTC';
  const amount=Math.abs(value);
  const level=value>=5000 || (btc && value<=-5000)?2:btc && amount>=2000?1:0;
  const band=level*Math.sign(value);
  if(!level || (Math.sign(previous)===Math.sign(band) && Math.abs(previous)>=level)) return {band};
  const direction=btc?(value>0?'净流入':'净流出'):'净流出';
  const asset=item.chain, headline=item.label_cn+' 24 小时'+direction+' '+Number(amount.toFixed(6))+' '+asset;
  const explorerLink=addressExplorerUrl(asset,item.address);
  const label=level===2?'🔴 高':'🟡 中';
  return {band,alert:{id:asset+':window:'+item.addressKey+':'+now,chain:asset,asset,address:item.address,
    addressKey:item.addressKey,label_cn:item.label_cn,category:item.category,amount,usdValue:Math.round(amount*prices[asset]),
    timestamp:new Date(now).toISOString(),timestampUtc8:formatUtc8(now),direction:'window',confirmed:true,
    severity:level===2?'high':'medium',level:label,headline,explorerLink,
    message:['【'+label+'】'+headline,'时间：'+formatUtc8(now)+' (UTC+8)','地址：'+item.address,'链上查看：'+explorerLink].join('\n')}};
}

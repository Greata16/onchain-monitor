import test from 'node:test';
import assert from 'node:assert/strict';
import {pushMessage} from '../scripts/notifier.mjs';
import {evaluateEvent,buildWatchlistLookup,consolidateAlerts} from '../scripts/rules-engine.mjs';
const alert=(item,extra)=>evaluateEvent({...item,addressKey:item.address,label_cn:'sample',sources:[],suggested_alert_threshold:''},
  {asset:item.chain,txid:'sample',direction:'out',amount:1,confirmed:true,timestampMs:1700000000000,...extra},
  {BTC:1,ETH:1},buildWatchlistLookup([]));
test('HTTP 503 cannot count as delivered',async t=>{
  for(const k of Object.keys(process.env)) if(/TELEGRAM|WEBHOOK/.test(k)) delete process.env[k];
  process.env.WEBHOOK_URL='https://example.invalid';
  t.mock.method(globalThis,'fetch',async()=>new Response('offline fixture',{status:503}));
  assert.equal((await pushMessage('mock')).sent,0);
});
test('old Binance wallet small transfer',()=>{
  assert.ok(alert({chain:'BTC',address:'34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo',category:'交易所冷钱包'},{amount:.005}));
});
test('unsuccessful ETH transfer should not alert',()=>{
  assert.ok(!alert({chain:'ETH',address:'demo',category:'交易所冷钱包'},{amount:6000,confirmed:false}));
});
test('newer internal rebalance must not suppress external withdrawal',()=>{
  const item={chain:'BTC',address:'source',category:'Binance新冷钱包'};
  const external=alert(item,{counterpartyAddr:'unknown'});
  const internal=alert(item,{counterpartyAddr:'internal',counterpartyTag:'Binance',timestampMs:1700000060000,txid:'other'});
  assert.equal(internal.severity,'info');
  assert.equal(external.severity,'high');
  assert.ok(consolidateAlerts([internal,external]).some(a=>a.severity==='high'));
});

import {deliver} from '../scripts/notifier.mjs';
import {pagesUntil,rollingAlert,supplyEvents} from '../scripts/history.mjs';
import {USDT_CONTRACT} from '../scripts/rules-engine.mjs';

test('partial failure retries only failed channel, without leaking URL',async t=>{
  process.env.DISCORD_WEBHOOK_URL='https://discord.invalid';
  process.env.WEBHOOK_URL='https://generic.invalid';
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    return new Response('',{status:url.includes('generic') && calls.length<=2?503:200});
  });
  const first=await deliver([{id:'a',severity:'high',message:'alert'}]);
  assert.deepEqual(first.retry,[{id:'a',message:'alert',failed:['generic']}]);
  assert.equal((await deliver([],first.retry)).retry.length,0);
  assert.equal(calls.filter(x=>x.includes('discord')).length,1);
});

test('BTC confirmation is independently actionable',()=>{
  const address={chain:'BTC',category:'政府/执法',address:'demo'};
  const a=alert(address,{amount:1001,confirmed:false}), b=alert(address,{amount:1001});
  assert.notEqual(a.id,b.id);
  assert.equal(a.severity,'medium');
  assert.equal(b.severity,'high');
  assert.equal(consolidateAlerts([a,b]).length,2);
});

test('Blockscout follows next_page_params, rejects interrupted history',async()=>{
  const first={items:[{timestamp:'2026-01-04'}],next_page_params:{index:9}};
  const result=await pagesUntil('https://test.invalid/?type=ERC-20',Date.parse('2026-01-02'),async url=>
    url.includes('index=9')?{items:[{timestamp:'2026-01-02'},{timestamp:'2026-01-01'}]}:first);
  assert.equal(result.length,2);
  await assert.rejects(pagesUntil('https://test.invalid',0,async()=>first));
});

test('USDT Issue after first block range, failure does not return a cursor',async()=>{
  const rpc=async(method,[param])=>{
    if(method==='eth_getBlockByNumber') return {number:'0x104',timestamp:'0x123'};
    return Number(param.fromBlock)===251 && Array.isArray(param.topics[0]) ?
      [{topics:[param.topics[0][0]],blockNumber:'0x104',transactionHash:'tx',data:'100000000000000'}]:[];
  };
  const result=await supplyEvents(USDT_CONTRACT,0,rpc);
  assert.equal(result.supplyHeight,260);
  assert.equal(result.recentTxs[0].amount,1e8);
  assert.equal(result.recentTxs[0].direction,'mint');
  await assert.rejects(supplyEvents(USDT_CONTRACT,0,async(m,args)=>{
    if(Number(args[0].fromBlock)>250) throw Error('timeout');
    return rpc(m,args);
  }));
});
test('24h net thresholds re-arm only after falling or changing direction',()=>{
  const check=(chain,n,band)=>rollingAlert({chain,address:'demo',addressKey:'demo'},n,band,{ETH:1,BTC:1},1).alert?.severity;
  assert.equal(check('ETH',-5000),undefined);
  assert.equal(check('ETH',5000),'high');
  assert.equal(check('ETH',5100,2),undefined);
  assert.equal(check('BTC',-2000),'medium');
  assert.equal(check('BTC',-5000,-1),'high');
  assert.equal(check('BTC',5000,-2),'high');
});

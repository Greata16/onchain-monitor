import test from 'node:test';
import assert from 'node:assert/strict';
import {collectSince, scanBlockPages, poolWindow, solTransfers} from '../scripts/coverage.mjs';
import {buildWatchlistLookup, evaluateEvent, consolidateAlerts} from '../scripts/rules-engine.mjs';

test('transaction history crosses a full page and stops exactly at the checkpoint', async () => {
  const page = Array.from({length:25}, (_,i) => String(40-i));
  const read = async before => before ? ['15','14','13'] : page;
  assert.deepEqual(await collectSince(read, id=>id, '13', false, 25), [...page,'15','14']);
  await assert.rejects(collectSince(async before => {
    if (before) throw Error('timeout');
    return page;
  }, id=>id, '13', false, 25));
});

test('BTC scan includes transaction 151 and rejects a truncated page', async () => {
  const visited = [];
  const read = async offset => Array.from({length:Math.min(25,151-offset)},(_,i)=>offset+i+1);
  await scanBlockPages(151,read,tx=>visited.push(tx));
  assert.equal(visited.at(-1),151);
  await assert.rejects(scanBlockPages(151,async offset=> offset===150 ? [] : read(offset),()=>{}));
});

test('pool threshold uses balances at the finalized head and the 24h boundary', async () => {
  for (const out of [1,4999,5000]) {
    const rpc = async (method,[height,tag]) => {
      if (method === 'eth_getBalance') {
        assert.ok([1000,8200].includes(Number(tag)));
        return '0x'+(BigInt(Number(tag)===1000 ? 10000 : 10000-out)*10n**18n).toString(16);
      }
      const n=height==='finalized'?8200:Number(height);
      return {number:'0x'+n.toString(16),timestamp:'0x'+(n*12).toString(16)};
    };
    const result = await poolWindow('pool',rpc);
    assert.equal(result.netOutEth,out);
    assert.equal(result.high,out>=5000);
  }
  await assert.rejects(poolWindow('pool',async ()=>{throw Error('missing block')}));
});

test('SOL requires a qualifying outbound transfer and an attributed destination', () => {
  const address='source', dest='BmFdpraQhkiDQE6SnfG5omcA1VwzqfXrwtNYBwWTymy6';
  const instruction=(source,destination,amount)=>({program:'system',parsed:{type:'transfer',info:{source,destination,lamports:amount*1e9}}});
  const tx={transaction:{message:{instructions:[instruction(dest,address,60000)]}},
    meta:{err:null,innerInstructions:[{instructions:[instruction(address,dest,60000)]}]},blockTime:100};
  const [event]=solTransfers(tx,address,'signature');
  const item={chain:'SOL',category:'巨鲸/聪明钱',address,addressKey:address,label_cn:'test',sources:[]};
  const evaluate=e=>evaluateEvent(item,e,{SOL:1},buildWatchlistLookup([]));
  assert.equal(evaluate(event).txid,'signature');
  assert.equal(evaluate({...event,amount:30000}),null);
  assert.equal(evaluate({...event,counterpartyAddr:'unknown'}),null);
  assert.deepEqual(solTransfers({...tx,meta:{err:{failed:true}}},address,'sig'),[]);
});

test('merged alert and notification link to largest individual trade',()=>{
  const alerts=[6,5,9].map((amount,i)=>({chain:'BTC',amount,usdValue:amount,asset:'BTC',direction:'out',addressKey:'a',address:'a',
    timestamp:new Date(1700000000000-i*60000).toISOString(),txid:'tx'+amount,explorerLink:'url'+amount}));
  const [result]=consolidateAlerts(alerts);
  assert.equal(result.amount,20);
  assert.equal(result.txid,'tx9');
  assert.match(result.message,/url9/);
});

import csv,json,subprocess,time,concurrent.futures,datetime,pathlib,html
rows=list(csv.DictReader(open('watchlist.csv',encoding='utf-8-sig')))
def request(url,data=None):
    cmd=['curl','-fsS','--max-time','16',url]
    if data:cmd+=['-H','Content-Type: application/json','--data',json.dumps(data)]
    return json.loads(subprocess.check_output(cmd,stderr=subprocess.DEVNULL))
def scan(r):
    a=r['address'];c=r['chain']; rec=dict(chain=c,address=a,label=r['label_cn'],rule=r['suggested_alert_threshold'])
    for attempt in range(3):
        try:
            if c=='BTC':
                x=request(['https://mempool.space','https://blockstream.info','https://mempool.space'][attempt]+'/api/address/'+a+'/txs/chain')
                v=x[0]['txid'] if x else '无已确认交易'
            elif c=='SOL':
                x=request(['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'][attempt],{'jsonrpc':'2.0','id':1,'method':'getSignaturesForAddress','params':[a,{'limit':1,'commitment':'finalized'}]})['result']
                v=x[0]['signature'] if x else '无已确认交易'
            elif 'Hyper' in r['label_cn']:
                x=request('https://api.hyperliquid.xyz/info',{'type':'clearinghouseState','user':a});v=x['assetPositions'];rec['chain']='HyperCore'
            elif '合约' in r['label_cn']:
                b=request('https://ethereum-rpc.publicnode.com',{'jsonrpc':'2.0','method':'eth_getBlockByNumber','params':['finalized',False],'id':1})['result']
                v=f"已最终确认区块 {int(b['number'],16)} · {b['hash']}"
            else:
                mode='logs' if '合约' in r['label_cn'] else 'transactions'
                x=request('https://eth.blockscout.com/api/v2/addresses/'+a+'/'+mode)['items']
                v=(x[0].get('hash') or x[0].get('transaction_hash')) if x else '无记录'
                if v is None:raise ValueError()
            rec.update(cursor=v,checked=datetime.datetime.now(datetime.timezone.utc).isoformat());break
        except Exception:time.sleep(1+attempt)
    return rec
with concurrent.futures.ThreadPoolExecutor(5) as pool:
    futures=[]
    for r in rows:
        futures.append(pool.submit(scan,r));time.sleep(.51)
    data=[f.result() for f in futures]
out=pathlib.Path('.')
(out/'baseline.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
print('ok',sum('cursor' in d for d in data),len(data))

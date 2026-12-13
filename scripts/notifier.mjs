// Persist only channel names and public alert text, never credentials or endpoints.
function channels(text) {
  const env = process.env;
  const routes = new Map();
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID)
    routes.set('telegram', ['https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',
      {chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview:true}]);
  if (env.FEISHU_WEBHOOK_URL) routes.set('feishu',[env.FEISHU_WEBHOOK_URL,{msg_type:'text',content:{text}}]);
  if (env.DISCORD_WEBHOOK_URL) routes.set('discord',[env.DISCORD_WEBHOOK_URL,{content:text.slice(0,1950),allowed_mentions:{parse:[]}}]);
  if (env.WEBHOOK_URL) routes.set('generic',[env.WEBHOOK_URL,{text,timestamp:new Date().toISOString()}]);
  return routes;
}

export async function pushMessage(text, only) {
  const routes = channels(text);
  const requested = only ?? [...routes.keys()];
  const failed = [];
  await Promise.all(requested.map(async name => {
    if (!routes.has(name)) { failed.push(name); return; }
    const [url,body] = routes.get(name);
    try {
      const res = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
      if (!res.ok) throw Error('HTTP '+res.status);
      if (name==='telegram' && (await res.json()).ok!==true) throw Error('Rejected');
      if (name==='feishu') {
        const data=await res.json();
        if ((data.code ?? data.StatusCode)!==0) throw Error('Rejected');
      }
    } catch {
      console.warn('[Notification] delivery failed:',name);
      failed.push(name);
    }
  }));
  return {sent:requested.length-failed.length,failed};
}

export async function deliver(alerts, pending=[]) {
  const jobs = [...pending,...alerts.filter(a=>['medium','high'].includes(a.severity))
    .map(({id,message})=>({id,message}))];
  const retry=[];
  let sent=0;
  for (const job of jobs) {
    const result=await pushMessage(job.message,job.failed);
    if (result.sent) sent++;
    if (result.failed.length) retry.push({...job,failed:result.failed});
  }
  return {sent,retry};
}

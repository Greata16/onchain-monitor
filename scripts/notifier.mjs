/**
 * Optional alert push channels (Telegram, Feishu/Lark, Discord/Generic Webhook).
 * Silent no-op when environment variables are not configured.
 */

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Webhook HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

export async function pushMessage(text) {
  const tasks = [];

  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChatId = process.env.TELEGRAM_CHAT_ID;
  if (tgToken && tgChatId) {
    tasks.push(
      postJson(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        chat_id: tgChatId,
        text,
        disable_web_page_preview: true,
      }).catch((err) => console.error('[Notifier] Telegram failed:', err.message))
    );
  }

  const feishuUrl = process.env.FEISHU_WEBHOOK_URL;
  if (feishuUrl) {
    tasks.push(
      postJson(feishuUrl, {
        msg_type: 'text',
        content: { text },
      }).catch((err) => console.error('[Notifier] Feishu failed:', err.message))
    );
  }

  const discordUrl = process.env.DISCORD_WEBHOOK_URL;
  if (discordUrl) {
    tasks.push(
      postJson(discordUrl, {
        content: text.slice(0, 1950),
      }).catch((err) => console.error('[Notifier] Discord failed:', err.message))
    );
  }

  const genericUrl = process.env.WEBHOOK_URL;
  if (genericUrl) {
    tasks.push(
      postJson(genericUrl, {
        text,
        timestamp: new Date().toISOString(),
      }).catch((err) => console.error('[Notifier] Generic webhook failed:', err.message))
    );
  }

  if (tasks.length === 0) return { sent: 0 };
  await Promise.all(tasks);
  return { sent: tasks.length };
}

export async function pushAlerts(alerts) {
  // Section 6.5: 🟢 信息 goes to daily summary, do not spam individual push
  const actionable = alerts.filter((a) => a.severity === 'high' || a.severity === 'medium');
  let sentCount = 0;
  for (const alert of actionable) {
    const r = await pushMessage(alert.message);
    if (r.sent > 0) sentCount += 1;
  }
  return sentCount;
}

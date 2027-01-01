import type { CloudflareEnv } from './types.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendCloudflareEmail(
  env: CloudflareEnv,
  params: {
    to: string;
    subject: string;
    body: string;
    actionUrl?: string;
    actionLabel?: string;
  }
): Promise<void> {
  const appBase = (env.APP_URL || '').replace(/\/$/, '');
  const fullActionUrl =
    params.actionUrl && params.actionUrl.startsWith('/') && appBase
      ? `${appBase}${params.actionUrl}`
      : params.actionUrl || '';

  try {
    await env.DB.prepare(
      `INSERT INTO notification_log (channel, recipient, subject, body, action_url)
       VALUES ('email', ?, ?, ?, ?)`
    )
      .bind(params.to, params.subject, params.body, fullActionUrl || null)
      .run();
  } catch {
    // Do not block primary flow on log error
  }

  const resendKey = (env.RESEND_API_KEY || '').trim();
  if (!resendKey || !params.to.includes('@')) return;

  const fromAddress = (env.EMAIL_FROM || 'zain.cz <noreply@zain.cz>').trim();
  const safeBody = escapeHtml(params.body).replace(/\n/g, '<br/>');
  const buttonHtml = fullActionUrl
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(fullActionUrl)}" style="display:inline-block;background:#00B86B;color:#ffffff;padding:12px 22px;text-decoration:none;font-weight:700">${escapeHtml(params.actionLabel || 'Otevřít na zain.cz')}</a></p>`
    : '';

  const html = `<!doctype html><html lang="cs"><body style="font-family:'Open Sans',Arial,sans-serif;background:#FAF9F6;color:#161A18;padding:24px;margin:0"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;padding:28px"><div style="font-size:20px;font-weight:800;margin-bottom:16px">zain<span style="color:#00B86B">.cz</span></div><p style="font-size:15px;line-height:1.6;margin:0">${safeBody}</p>${buttonHtml}</div></body></html>`;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.to],
        subject: params.subject,
        html,
        text: fullActionUrl ? `${params.body}\n\n${fullActionUrl}` : params.body,
      }),
    });
  } catch (err) {
    console.warn('[mailer] Resend dispatch failed:', (err as Error)?.message || 'unknown error');
  }
}

export async function sendCloudflareSms(
  env: CloudflareEnv,
  params: { phone: string; text: string; actionUrl?: string }
): Promise<void> {
  if (!params.phone) return;
  try {
    await env.DB.prepare(
      `INSERT INTO notification_log (channel, recipient, subject, body, action_url)
       VALUES ('sms', ?, 'SMS upozornění', ?, ?)`
    )
      .bind(params.phone, params.text, params.actionUrl || null)
      .run();
  } catch {
    // ignore log failure
  }

  const gwUrl = (env.SMS_GATEWAY_URL || '').trim();
  if (!gwUrl) return;
  try {
    await fetch(gwUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.SMS_GATEWAY_KEY ? { Authorization: `Bearer ${env.SMS_GATEWAY_KEY.trim()}` } : {}),
      },
      body: JSON.stringify({ to: params.phone, text: params.text }),
    });
  } catch (err) {
    console.warn('[mailer] SMS webhook failed:', (err as Error)?.message || 'unknown error');
  }
}

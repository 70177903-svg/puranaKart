const config = require('../config');

/**
 * Sends email verification codes via Resend REST API when RESEND_API_KEY is configured.
 * If not configured, falls back cleanly to demo mode so local/submission demos still work.
 */
async function sendVerificationEmail({ to, name, code, purpose = 'signup' }) {
  const subject =
    purpose === 'signup'
      ? `Your puranaKart Verification Code: ${code}`
      : `Your puranaKart Reset Code: ${code}`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;border:1px solid #CBE2D3;border-radius:14px;overflow:hidden;background:#FAFCFA">
      <div style="background:#0B4625;color:#F4FAF5;padding:20px 24px">
        <h2 style="margin:0;font-size:20px">puranaKart</h2>
        <p style="margin:4px 0 0;font-size:13px;color:#D8EDE0">Recycle • Reuse • Renew</p>
      </div>
      <div style="padding:24px;color:#0B331C">
        <p style="margin:0 0 12px">Assalam-o-Alaikum <strong>${escapeHtml(name || 'there')}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;color:#4A6856">
          Use the 6-digit verification code below to verify your email and activate your puranaKart account. This code expires in <strong>10 minutes</strong>.
        </p>
        <div style="background:#D8EDE0;border:2px dashed #158A24;border-radius:12px;padding:16px;text-align:center;margin:18px 0">
          <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#0B4625;font-family:monospace">${escapeHtml(code)}</span>
        </div>
        <p style="margin:0;font-size:12px;color:#4A6856">
          If you did not request this code, you can safely ignore this email.
        </p>
      </div>
    </div>
  `;

  if (!config.RESEND_API_KEY) {
    return {
      sent: false,
      deliveryMode: 'demo',
      message: 'Verification code generated (demo mode — add RESEND_API_KEY in Vercel to deliver live emails).',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.EMAIL_FROM,
        to: [to],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[Email] Resend API error:', res.status, errText);
      return {
        sent: false,
        deliveryMode: 'demo_fallback',
        message: 'Email provider unavailable — code returned for testing.',
      };
    }

    const data = await res.json();
    return {
      sent: true,
      deliveryMode: 'resend',
      id: data.id || null,
      message: `Verification code sent to ${to}.`,
    };
  } catch (err) {
    console.error('[Email] Failed:', err.message);
    return {
      sent: false,
      deliveryMode: 'demo_fallback',
      message: 'Email delivery failed — code returned for testing.',
    };
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = { sendVerificationEmail };

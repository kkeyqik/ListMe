import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email';
import { sendPushToUser } from '@/lib/push';
import { isSyntheticEmail } from '@/lib/ids';
import { absoluteUrl } from '@/lib/site-url';

interface NotifyOptions {
  title: string;
  message: string;
  /** In-app path, e.g. /dashboard/interests */
  link?: string;
  /** Also email the user when they have a real address */
  email?: boolean;
  /** Also send a web push to their devices (default true) */
  push?: boolean;
  emailSubject?: string;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/**
 * In-app notification, plus web push and (optionally) email. Each channel is
 * best-effort: one failing never stops the others, and this never throws.
 */
export async function notifyUser(userId: string, opts: NotifyOptions): Promise<void> {
  const link = opts.link || '/dashboard/notifications';
  try {
    await prisma.notification.create({
      data: { userId, title: opts.title.slice(0, 200), message: opts.message.slice(0, 1000), link },
    });
  } catch (err) {
    console.error('[notify] in-app failed:', err instanceof Error ? err.message : err);
  }

  const tasks: Promise<unknown>[] = [];
  if (opts.push !== false) {
    tasks.push(sendPushToUser(userId, { title: opts.title, body: opts.message, url: link }));
  }
  if (opts.email) {
    tasks.push(
      (async () => {
        const user = await prisma.profile.findUnique({ where: { id: userId }, select: { email: true, name: true } });
        if (!user?.email || isSyntheticEmail(user.email) || !user.email.includes('@')) return;
        const url = absoluteUrl(link);
        await sendEmail({
          to: user.email,
          subject: opts.emailSubject || `${opts.title} | ListMe`,
          text: `Hi ${user.name || 'there'},\n\n${opts.message}\n\nOpen ListMe: ${url}\n\nListMe - zero brokerage property listings`,
          html: `<div style="font-family:Inter,Arial,sans-serif;color:#0A1128;max-width:560px">
<h2 style="font-family:Outfit,Arial,sans-serif;margin:0 0 12px">${escapeHtml(opts.title)}</h2>
<p style="line-height:1.6">Hi ${escapeHtml(user.name || 'there')},</p>
<p style="line-height:1.6">${escapeHtml(opts.message)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#0A1128;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Open ListMe</a></p>
<p style="color:#607A66;font-size:12px">ListMe - zero brokerage property listings</p></div>`,
          metadata: { type: 'NOTIFICATION', userId },
        });
      })()
    );
  }
  const results = await Promise.allSettled(tasks);
  for (const r of results) {
    if (r.status === 'rejected') console.error('[notify] channel failed:', r.reason instanceof Error ? r.reason.message : r.reason);
  }
}

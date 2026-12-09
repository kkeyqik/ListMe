import type { Instrumentation } from 'next';

export function register() {
  // Nothing to set up; this file exists for onRequestError.
}

/**
 * Server error monitoring: every uncaught error in a page render, route
 * handler, server action or proxy is stored as a SYSTEM_ERROR row (the same
 * place browser errors go), so it shows in Admin > Activity Log and in the
 * Analytics page's error count. Query strings are dropped (they can carry
 * personal data or tokens).
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const error = err instanceof Error ? err : new Error(String(err));
    const digest =
      typeof err === 'object' && err !== null && 'digest' in err ? String((err as { digest: unknown }).digest) : undefined;
    const path = (request.path || '').split(/[?#]/)[0].slice(0, 500);
    const { prisma } = await import('@/lib/prisma');
    await prisma.userActivityLog.create({
      data: {
        action: 'SYSTEM_ERROR',
        entityId: path,
        metadata: {
          errorMessage: (error.message || 'Server error').slice(0, 2000),
          errorStack: (error.stack || '').slice(0, 8000),
          errorSource: 'server',
          digest: digest ?? null,
          method: request.method,
          routePath: context.routePath,
          routeType: context.routeType,
          pageUrl: path,
          timestamp: new Date().toISOString(),
        },
      },
    });
  } catch (logErr) {
    // The database itself may be the failure; don't loop, just log.
    console.error('[onRequestError] could not store server error:', logErr instanceof Error ? logErr.message : logErr);
  }
};

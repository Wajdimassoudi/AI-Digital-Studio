import type { Request, Response } from 'express';
import app from '../server';

export default function handler(req: Request, res: Response) {
  const rawUrl = req.url || '/';

  if (rawUrl.startsWith('/api/index') || rawUrl.includes('__path=')) {
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();

    if (rewrittenPath !== null) {
      const cleanPath = rewrittenPath.replace(/^\/+/, '');
      req.url = cleanPath ? `/api/${cleanPath}${qs ? `?${qs}` : ''}` : `/api${qs ? `?${qs}` : ''}`;
    } else {
      req.url = `${parsed.pathname}${qs ? `?${qs}` : ''}`;
    }
    (req as Request & { originalUrl?: string }).originalUrl = req.url;
  }

  try {
    const isStripeWebhook = (req.url || '').startsWith('/api/webhooks/stripe');
    if (
      !isStripeWebhook &&
      req.body !== undefined &&
      req.body !== null &&
      typeof req.body === 'object' &&
      !Buffer.isBuffer(req.body)
    ) {
      (req as Request & { _body?: boolean })._body = true;
    }
  } catch {
    // Let Express body-parser read stream if runtime body getter is unavailable
  }

  return app(req, res);
}

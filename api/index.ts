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

  // If Vercel's Node runtime already parsed JSON body before Express middleware runs,
  // mark _body = true (except Stripe raw webhook route) so body-parser doesn't re-read an ended stream.
  const isStripeWebhook = (req.url || '').startsWith('/api/webhooks/stripe');
  if (
    !isStripeWebhook &&
    req.body !== undefined &&
    typeof req.body === 'object' &&
    !Buffer.isBuffer(req.body)
  ) {
    (req as Request & { _body?: boolean })._body = true;
  }

  return app(req, res);
}

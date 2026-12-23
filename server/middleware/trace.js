import crypto from 'crypto';

function generateTraceId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(4).toString('hex');
  return `trc_${datePart}_${randomPart}`;
}

export function traceMiddleware(req, res, next) {
  const incoming = req.headers['x-trace-id'];
  const traceId =
    typeof incoming === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming.trim())
      ? incoming.trim()
      : generateTraceId();

  req.traceId = traceId;
  res.setHeader('X-Trace-Id', traceId);
  return next();
}

export default traceMiddleware;

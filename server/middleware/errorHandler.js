export function errorHandler(err, req, res, next) {
  const traceId = req?.traceId || null;

  if (err && err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      code: 400,
      message: '請求內容 JSON 格式不正確，請檢查後重試',
      trace_id: traceId
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      code: 413,
      message: '請求內容超過大小上限（1MB）',
      trace_id: traceId
    });
  }

  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500;

  if (statusCode >= 500) {
    console.error(`[CSH-HealthBank][Error][trace=${traceId || 'none'}]`, err?.message || err);
  }

  return res.status(statusCode).json({
    code: statusCode,
    message: statusCode >= 500 ? '系統暫時發生異常，請稍後再試' : (err?.message || '請求處理失敗'),
    trace_id: traceId
  });
}

export default errorHandler;

const errorHandler = (err, req, res, next) => {
  // Handle malformed JSON request bodies cleanly
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON in request body'
    });
  }

  // Handle oversized request payloads cleanly
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Request payload exceeds maximum allowed size'
    });
  }

  console.error('[Global Error Handler]:', err);

  const statusCode = err.statusCode || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500);

  // Never expose internal SQL error messages or stack traces in 500 responses
  const isServerError = statusCode >= 500;
  const safeMessage = isServerError
    ? 'An unexpected internal error occurred. Please try again later.'
    : (err.message || 'Request could not be processed');

  res.status(statusCode).json({
    success: false,
    message: safeMessage
  });
};

module.exports = errorHandler;

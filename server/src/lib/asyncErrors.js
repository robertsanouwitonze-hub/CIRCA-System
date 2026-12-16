'use strict';

// Express 4 does not catch a rejected promise returned by an async route
// handler. Patch the router layer once so a rejected handler is forwarded to the
// error middleware instead of becoming an unhandled rejection that kills the
// process.
const Layer = require('express/lib/router/layer');

const originalHandleRequest = Layer.prototype.handle_request;

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  const fn = this.handle;
  if (typeof fn !== 'function' || fn.length > 3) {
    return originalHandleRequest.call(this, req, res, next);
  }
  try {
    const result = fn(req, res, next);
    if (result && typeof result.then === 'function') result.catch(next);
  } catch (err) {
    next(err);
  }
  return undefined;
};

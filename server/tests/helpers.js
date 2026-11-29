import { EventEmitter } from 'node:events';

export function callApp(app, { method = 'GET', url = '/', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method.toUpperCase();
    req.url = url;
    req.originalUrl = url;
    req.headers = { ...headers };
    if (body !== null && body !== undefined) {
      req.body = body;
      req._body = true;
      if (!req.headers['content-type']) {
        req.headers['content-type'] = 'application/json';
      }
    }
    req.connection = {};
    req.socket = {};

    const chunks = [];
    const resHeaders = {};
    let statusCode = 200;

    const res = {
      statusCode: 200,
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      removeHeader(k) {
        delete resHeaders[k.toLowerCase()];
      },
      status(code) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      set(k, v) {
        if (typeof k === 'object') {
          for (const [key, val] of Object.entries(k)) this.setHeader(key, val);
        } else {
          this.setHeader(k, v);
        }
        return this;
      },
      type(t) {
        this.setHeader('content-type', t);
        return this;
      },
      json(data) {
        this.setHeader('content-type', 'application/json');
        const payload = JSON.stringify(data);
        resolve({
          status: statusCode,
          headers: resHeaders,
          body: data,
          text: payload,
        });
      },
      send(data) {
        if (Buffer.isBuffer(data)) {
          resolve({ status: statusCode, headers: resHeaders, body: data, buffer: data });
        } else if (typeof data === 'object') {
          this.json(data);
        } else {
          resolve({ status: statusCode, headers: resHeaders, body: data, text: String(data) });
        }
      },
      end(data) {
        if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
        const buf = Buffer.concat(chunks);
        resolve({ status: statusCode, headers: resHeaders, buffer: buf, text: buf.toString('utf8') });
      },
      write(chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      on() { return this; },
      once() { return this; },
      emit() { return false; },
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, headers: resHeaders, body: null });
    });
  });
}

// server.js
// ============================================================
// 1. High-performance SOCKS5 proxy (multi-type-proxy)
// 2. Express HTTP server serving:
//    - CDN script at /proxy-client.js
//    - API endpoint /proxy-fetch that uses the SOCKS5 proxy
// ============================================================

const MultiTypeProxy = require('multi-type-proxy');
const express = require('express');
const fetch = require('node-fetch');        // npm install node-fetch@2
const { SocksProxyAgent } = require('socks-proxy-agent'); // npm install socks-proxy-agent

// ---------- 1. Start SOCKS5 proxy on port 1080 ----------
const socks5Proxy = new MultiTypeProxy();
socks5Proxy.listen(1080);
console.log('SOCKS5 proxy listening on port 1080');

// Optional: authentication and connection logging
socks5Proxy.authenticate = (auth) => {
  // Remove or modify for production
  return new Promise((resolve) => resolve(true));
};
socks5Proxy.connected = (address) => {
  console.log(`Client connected from ${address.address}:${address.port}`);
};

// ---------- 2. Express server (HTTP) on port 3000 ----------
const app = express();

// Serve the CDN script (static JavaScript)
app.get('/proxy-client.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.send(`
    // CDN script – embed in any website's <head>
    (function() {
      // Proxy API base URL (change to your server's public address)
      const PROXY_API = 'http://localhost:3000/proxy-fetch';
      
      window.proxyFetch = async function(url, options = {}) {
        try {
          const response = await fetch(PROXY_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, ...options })
          });
          const data = await response.json();
          return data;
        } catch (err) {
          console.error('Proxy fetch error:', err);
          return { error: err.message };
        }
      };

      // Example: automatically test proxy on page load (optional)
      window.addEventListener('DOMContentLoaded', () => {
        console.log('SOCKS5 proxy CDN loaded – use window.proxyFetch(url)');
      });
    })();
  `);
});

// API endpoint that fetches any URL through the SOCKS5 proxy
app.post('/proxy-fetch', express.json(), async (req, res) => {
  const { url, method = 'GET', headers = {}, body = null } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'Missing "url" field' });
  }

  try {
    // Create a SOCKS5 agent pointing to our local proxy
    const agent = new SocksProxyAgent('socks5://127.0.0.1:1080');
    const fetchOptions = {
      method,
      headers,
      agent,
    };
    if (body && (method === 'POST' || method === 'PUT')) {
      fetchOptions.body = JSON.stringify(body);
      fetchOptions.headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, fetchOptions);
    const responseBody = await response.text();
    res.json({
      status: response.status,
      statusText: response.statusText,
      headers: response.headers.raw(),
      body: responseBody
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(3000, '0.0.0.0', () => {
  console.log('HTTP helper server on port 3000');
  console.log('CDN script available at http://<your-ip>:3000/proxy-client.js');
  console.log('API endpoint: POST http://<your-ip>:3000/proxy-fetch');
});
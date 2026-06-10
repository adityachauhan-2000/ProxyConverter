// server.js
// ============================================================
// 1. SOCKS5 proxy (multi-type-proxy) listening locally
// 2. Express HTTP server serving:
//    - Premium dashboard at /
//    - CDN script at /proxy-client.js (dynamic URL auto-detection)
//    - API endpoint /proxy-fetch (CORS enabled)
//    - WebSocket tunnel at /tunnel (tunnels SOCKS5 over WebSocket)
// ============================================================

const MultiTypeProxy = require('multi-type-proxy');
const express = require('express');
const fetch = require('node-fetch');        // npm install node-fetch@2
const { SocksProxyAgent } = require('socks-proxy-agent'); // npm install socks-proxy-agent
const WebSocket = require('ws');            // npm install ws
const net = require('net');
const fs = require('fs');
const path = require('path');
const http = require('http');

const SOCKS_PORT = process.env.SOCKS_PORT || 1080;
const HTTP_PORT = process.env.PORT || 3000;

// ---------- 1. Start SOCKS5 proxy on local port ----------
const socks5Proxy = new MultiTypeProxy();
socks5Proxy.listen(SOCKS_PORT);
console.log(`Local SOCKS5 proxy listening on port ${SOCKS_PORT}`);

// Optional connection logging
socks5Proxy.authenticate = (auth) => {
  return new Promise((resolve) => resolve(true));
};
socks5Proxy.connected = (address) => {
  console.log(`Proxy connection from ${address.address}:${address.port}`);
};

// ---------- 2. Express server (HTTP) ----------
const app = express();

// CORS Middleware to allow embedding the client script and invoking /proxy-fetch from any domain
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, PATCH, DELETE');
  
  const reqHeaders = req.headers['access-control-request-headers'];
  if (reqHeaders) {
    res.setHeader('Access-Control-Allow-Headers', reqHeaders);
  } else {
    res.setHeader('Access-Control-Allow-Headers', 'X-Requested-With,content-type,Authorization');
  }
  
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Serve the beautiful interactive dashboard at root
app.get('/', (req, res) => {
  try {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    const publicUrl = `${protocol}://${host}`;

    const templatePath = path.join(__dirname, 'dashboard.html');
    if (fs.existsSync(templatePath)) {
      let html = fs.readFileSync(templatePath, 'utf8');
      html = html.replace(/{{PUBLIC_URL}}/g, publicUrl);
      res.send(html);
    } else {
      res.status(500).send('Dashboard template not found');
    }
  } catch (err) {
    res.status(500).send(`Server error: ${err.message}`);
  }
});

// Serve the CDN script (static JavaScript with auto-detected public URL)
app.get('/proxy-client.js', (req, res) => {
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.get('host');
  const publicUrl = `${protocol}://${host}`;
  const PROXY_API = `${publicUrl}/proxy-fetch`;

  res.setHeader('Content-Type', 'application/javascript');
  res.send(`
    // CDN script – embed in any website's <head>
    (function() {
      const PROXY_API = '${PROXY_API}';
      
      window.proxyFetch = async function(url, options = {}) {
        try {
          const { method = 'GET', headers = {}, body = null } = options;
          const fetchBody = {
            url,
            method,
            headers
          };
          if (body) {
            fetchBody.body = body;
          }

          const response = await fetch(PROXY_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fetchBody)
          });
          const data = await response.json();
          return data;
        } catch (err) {
          console.error('Proxy fetch error:', err);
          return { error: err.message };
        }
      };

      console.log('SOCKS5 proxy CDN loaded – use window.proxyFetch(url, options)');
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
    const agent = new SocksProxyAgent(`socks5://127.0.0.1:${SOCKS_PORT}`);
    const fetchOptions = {
      method,
      headers: { ...headers },
      agent,
    };

    if (body && (method === 'POST' || method === 'PUT')) {
      fetchOptions.body = typeof body === 'object' ? JSON.stringify(body) : body;
      if (!fetchOptions.headers['Content-Type']) {
        fetchOptions.headers['Content-Type'] = 'application/json';
      }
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

// ---------- 3. WebSocket SOCKS5 Tunnel Server ----------
const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

wss.on('connection', (ws) => {
  console.log('Local SOCKS5 client connected via WebSocket tunnel');

  // Connect to local SOCKS5 proxy server
  const tcpSocket = net.connect(SOCKS_PORT, '127.0.0.1', () => {
    console.log(`WebSocket tunnel successfully bridged to local SOCKS5 proxy on port ${SOCKS_PORT}`);
  });

  ws.on('message', (message, isBinary) => {
    const data = isBinary ? message : Buffer.from(message);
    tcpSocket.write(data);
  });

  tcpSocket.on('data', (data) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data, { binary: true });
    }
  });

  ws.on('close', () => {
    console.log('WebSocket tunnel client disconnected');
    tcpSocket.end();
  });

  tcpSocket.on('close', () => {
    console.log('Tunnel connection to local SOCKS5 proxy closed');
    ws.close();
  });

  ws.on('error', (err) => {
    console.error('WebSocket tunnel error:', err.message);
    tcpSocket.end();
  });

  tcpSocket.on('error', (err) => {
    console.error('SOCKS5 socket connection error:', err.message);
    ws.close();
  });
});

// Delegate connection upgrades to wss for the '/tunnel' path
server.on('upgrade', (request, socket, head) => {
  try {
    const urlObj = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (urlObj.pathname === '/tunnel') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  } catch (err) {
    console.error('WebSocket upgrade error:', err.message);
    socket.destroy();
  }
});

// Start the HTTP / WebSocket server
server.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`===================================================`);
  console.log(`Server is running successfully on port ${HTTP_PORT}`);
  console.log(`Dynamic CDN Script: http://localhost:${HTTP_PORT}/proxy-client.js`);
  console.log(`API Fetch Endpoint: POST http://localhost:${HTTP_PORT}/proxy-fetch`);
  console.log(`WebSocket Tunnel:   ws://localhost:${HTTP_PORT}/tunnel`);
  console.log(`===================================================`);
});
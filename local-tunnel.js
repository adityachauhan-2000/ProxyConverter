// local-tunnel.js
// ============================================================
// Run this script locally to tunnel SOCKS5 traffic to Render.
// Usage: node local-tunnel.js <websocket-tunnel-url-or-http-url> [local-port]
// Example: node local-tunnel.js wss://procode.onrender.com 1080
// ============================================================

const net = require('net');
const WebSocket = require('ws');

const targetUrl = process.argv[2];
const localPort = parseInt(process.argv[3] || '1080', 10);

if (!targetUrl) {
  console.error('\x1b[31mError: Missing server URL.\x1b[0m');
  console.error('\x1b[33mUsage: node local-tunnel.js <server-url> [local-port]\x1b[0m');
  console.error('Example: node local-tunnel.js https://my-proxy-app.onrender.com 1080');
  process.exit(1);
}

// Convert HTTP/HTTPS URLs to WS/WSS
let wsUrl = targetUrl;
if (wsUrl.startsWith('http://')) {
  wsUrl = wsUrl.replace('http://', 'ws://');
} else if (wsUrl.startsWith('https://')) {
  wsUrl = wsUrl.replace('https://', 'wss://');
} else if (!wsUrl.startsWith('ws://') && !wsUrl.startsWith('wss://')) {
  wsUrl = 'wss://' + wsUrl;
}

// Ensure it points to the /tunnel endpoint
if (!wsUrl.endsWith('/tunnel')) {
  wsUrl = wsUrl.replace(/\/$/, '') + '/tunnel';
}

const server = net.createServer((localSocket) => {
  console.log(`[Local SOCKS5] Connection received from ${localSocket.remoteAddress}:${localSocket.remotePort}`);

  // Initiate WebSocket connection to remote Render server
  const ws = new WebSocket(wsUrl);
  
  let wsOpen = false;
  const bufferQueue = [];

  ws.on('open', () => {
    wsOpen = true;
    console.log(`[Tunnel] Connection established with remote server: ${wsUrl}`);
    // Flush buffered bytes
    while (bufferQueue.length > 0) {
      ws.send(bufferQueue.shift(), { binary: true });
    }
  });

  localSocket.on('data', (data) => {
    if (wsOpen) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data, { binary: true });
      }
    } else {
      bufferQueue.push(data); // Buffer data until WS connects
    }
  });

  ws.on('message', (message) => {
    localSocket.write(message);
  });

  ws.on('close', () => {
    console.log('[Tunnel] Remote WebSocket tunnel closed');
    localSocket.end();
  });

  localSocket.on('close', () => {
    console.log('[Local SOCKS5] Client socket disconnected');
    ws.close();
  });

  ws.on('error', (err) => {
    console.error('[Tunnel] WebSocket error:', err.message);
    localSocket.end();
  });

  localSocket.on('error', (err) => {
    console.error('[Local SOCKS5] Socket error:', err.message);
    ws.close();
  });
});

server.on('error', (err) => {
  console.error(`[Local SOCKS5] Server error: ${err.message}`);
});

server.listen(localPort, '127.0.0.1', () => {
  console.log(`\x1b[32m===================================================\x1b[0m`);
  console.log(`\x1b[32mSOCKS5 Local Tunnel Client is Active\x1b[0m`);
  console.log(`Listening on:   \x1b[36msocks5://127.0.0.1:${localPort}\x1b[0m`);
  console.log(`Tunneling to:   \x1b[36m${wsUrl}\x1b[0m`);
  console.log(`===================================================`);
  console.log(`You can now configure your browser proxy extension`);
  console.log(`or Selenium scripts to use socks5://127.0.0.1:${localPort}`);
  console.log(`===================================================`);
});

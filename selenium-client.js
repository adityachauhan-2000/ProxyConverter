// selenium-client.js
// ============================================================
// Selenium test client configured to route traffic through
// the local SOCKS5 tunnel connected to the Render proxy server.
//
// PREREQUISITE:
// Make sure you have started your local tunnel first:
//   node local-tunnel.js <render-url> 1080
// ============================================================

const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

// SOCKS5 tunnel port (ensure it matches the local-tunnel.js port)
const TUNNEL_PORT = 1080;

// Configure Chrome to route traffic through the SOCKS5 tunnel
const options = new chrome.Options();
options.addArguments(`--proxy-server=socks5://127.0.0.1:${TUNNEL_PORT}`);

// Disable automation flags to appear more like a real human browser
options.addArguments('--disable-blink-features=AutomationControlled');
options.setUserPreferences({
  'credentials_enable_service': false,
  'profile.password_manager_enabled': false
});

async function runTest() {
  console.log(`Initializing Selenium Chrome instance routing through SOCKS5 tunnel on port ${TUNNEL_PORT}...`);
  
  let driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .build();

  try {
    // 1. Fetch IP to verify SOCKS5 routing
    console.log('Navigating to api.ipify.org to check proxy IP...');
    await driver.get('https://api.ipify.org?format=json');
    let rawJson = await driver.findElement({ tagName: 'body' }).getText();
    console.log(`\x1b[32mProxy routing verified! Returned IP details: ${rawJson}\x1b[0m`);

    // 2. Load detailed check page
    console.log('Loading detailed IP lookup page...');
    await driver.get('https://whatismyipaddress.com');
    
    // Hold browser open for 5 seconds to manually observe
    await driver.sleep(5000); 
  } catch (err) {
    console.error(`\x1b[31mError during execution: ${err.message}\x1b[0m`);
  } finally {
    console.log('Closing browser session...');
    await driver.quit();
  }
}

runTest().catch(console.error);
// selenium-client.js
// ============================================================
// Uses the SOCKS5 proxy (port 1080) for all browser traffic
// ============================================================

const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const path = require('path');

// Configure Chrome to use the SOCKS5 proxy
const options = new chrome.Options();
options.addArguments(`--proxy-server=socks5://127.0.0.1:1080`);
// Optional: disable automation flags to appear more like a real user
options.addArguments('--disable-blink-features=AutomationControlled');
options.setUserPreferences({
  'credentials_enable_service': false,
  'profile.password_manager_enabled': false
});

async function runTest() {
  let driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .build();

  try {
    await driver.get('https://api.ipify.org'); // returns your public IP
    let ip = await driver.findElement({ tagName: 'body' }).getText();
    console.log(`Your IP through SOCKS5 proxy: ${ip}`);

    // Also test a website that shows detailed proxy info
    await driver.get('https://whatismyipaddress.com');
    await driver.sleep(3000); // wait to see result manually
  } finally {
    await driver.quit();
  }
}

runTest().catch(console.error);
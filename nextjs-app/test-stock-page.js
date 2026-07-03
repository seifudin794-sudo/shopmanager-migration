const { chromium } = require('playwright');
const http = require('http');

function startKeepAlive() {
  const interval = setInterval(() => {
    try { http.get('http://localhost:3000/').on('error', () => {}); } catch(e) {}
  }, 2000);
  return () => clearInterval(interval);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run() {
  const stopKeepAlive = startKeepAlive();
  const browser = await chromium.launch({ 
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    headless: true 
  });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  
  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => consoleErrors.push('PAGE_ERROR: ' + err.message));

  const results = {
    login: null,
    stockPage: null,
    addQuantity: { clicked: false, modalOpened: false, modalContent: null, screenshot: null, error: null },
    edit: { clicked: false, modalOpened: false, modalContent: null, screenshot: null, error: null },
    history: { clicked: false, modalOpened: false, modalContent: null, tabs: [], screenshot: null, error: null },
    delete: { clicked: false, dialogOpened: false, dialogContent: null, screenshot: null, error: null },
    consoleErrors: []
  };

  try {
    // STEP 1: Navigate to homepage
    console.log('=== STEP 1: Navigate to homepage ===');
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 30000 });
    console.log('URL:', page.url(), 'Title:', await page.title());
    await page.screenshot({ path: '/home/z/my-project/screenshots/01-homepage.png' });

    // STEP 2: Login
    console.log('\n=== STEP 2: Login ===');
    const usernameInput = page.locator('input').first();
    const passwordInput = page.locator('input[type="password"]');
    
    if (await usernameInput.isVisible()) {
      await usernameInput.fill('admin');
      await passwordInput.fill('admin123');
      console.log('Filled credentials: admin / admin123');
      
      const submitBtn = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Login")').first();
      await submitBtn.click();
      console.log('Clicked submit button');
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await sleep(2000);
      console.log('After login URL:', page.url());
      await page.screenshot({ path: '/home/z/my-project/screenshots/02-after-login.png' });
      results.login = 'SUCCESS - Logged in as admin';
    }

    // STEP 3: Navigate to Add Stock
    console.log('\n=== STEP 3: Navigate to Add Stock ===');
    // Find "ADD STOCK" in sidebar
    const addStockLink = page.getByText('ADD STOCK').first();
    if (await addStockLink.isVisible()) {
      await addStockLink.click();
      console.log('Clicked ADD STOCK link');
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await sleep(2000);
      console.log('After nav URL:', page.url());
      await page.screenshot({ path: '/home/z/my-project/screenshots/03-stock-page.png', fullPage: true });
      results.stockPage = 'SUCCESS - Navigated to stock page';
    } else {
      console.log('ERROR: ADD STOCK link not found');
      const bodyText = await page.evaluate(() => document.body.innerText.substring(0, 500));
      console.log('Page text:', bodyText);
      results.stockPage = 'FAILED - ADD STOCK link not found';
    }

    // Check that we have a stock table with action buttons
    const firstRowAddBtn = page.locator('button[title="Add Quantity"]').first();
    if (!(await firstRowAddBtn.isVisible().catch(() => false))) {
      console.log('ERROR: Stock table not loaded properly');
      // Maybe need to scroll
      await page.evaluate(() => window.scrollTo(0, 400));
      await sleep(1000);
    }

    // Take screenshot of the stock table
    await page.screenshot({ path: '/home/z/my-project/screenshots/03b-stock-table.png' });

    // Helper function to get modal content
    async function getModalInfo() {
      return await page.evaluate(() => {
        // Check for various dialog/modal patterns
        const dialog = document.querySelector('[role="dialog"]');
        const alertDialog = document.querySelector('[role="alertdialog"]');
        const radixDialog = document.querySelector('[data-state="open"]');
        const target = alertDialog || dialog || radixDialog;
        if (target) {
          // Get tabs if any
          const tabs = Array.from(target.querySelectorAll('[role="tab"]')).map(t => t.textContent.trim());
          const buttons = Array.from(target.querySelectorAll('button')).map(b => b.textContent.trim()).filter(Boolean);
          return {
            found: true,
            role: target.getAttribute('role'),
            text: target.textContent.substring(0, 300),
            tabs,
            buttons
          };
        }
        return { found: false };
      });
    }

    // Helper to close modal
    async function closeModal() {
      // Try Escape first
      await page.keyboard.press('Escape');
      await sleep(500);
      // If modal still open, try Cancel/X button
      const modal = await getModalInfo();
      if (modal.found) {
        const cancelBtn = page.locator('[role="dialog"] button:has-text("Cancel"), [role="dialog"] button[aria-label="Close"], [data-state="open"] button:has-text("Cancel"), [data-state="open"] button[aria-label="Close"]').first();
        if (await cancelBtn.isVisible().catch(() => false)) {
          await cancelBtn.click();
        } else {
          // Try X button
          const xBtn = page.locator('[role="dialog"] button svg.lucide-x, [data-state="open"] button svg.lucide-x').first();
          if (await xBtn.isVisible().catch(() => false)) {
            await xBtn.click({ force: true });
          }
        }
        await sleep(500);
      }
      // Double-check
      const stillOpen = await getModalInfo();
      if (stillOpen.found) {
        await page.keyboard.press('Escape');
        await sleep(500);
      }
    }

    // Scroll to make sure the first row is visible
    await page.evaluate(() => {
      const rows = document.querySelectorAll('tr');
      if (rows.length > 1) rows[1].scrollIntoView({ block: 'center' });
    });
    await sleep(1000);

    // =============================
    // STEP 6: Test Add Quantity (+)
    // =============================
    console.log('\n=== STEP 6: Test Add Quantity (+) button ===');
    const addQBtn = page.locator('button[title="Add Quantity"]').first();
    if (await addQBtn.isVisible().catch(() => false)) {
      await addQBtn.click();
      results.addQuantity.clicked = true;
      console.log('Clicked Add Quantity button');
      await sleep(2000);
      
      const addModal = await getModalInfo();
      results.addQuantity.modalOpened = addModal.found;
      results.addQuantity.modalContent = addModal.found ? addModal.text : null;
      console.log('Modal:', addModal.found ? 'OPENED' : 'NOT FOUND');
      if (addModal.found) console.log('Modal text:', addModal.text.substring(0, 200));
      
      await page.screenshot({ path: '/home/z/my-project/screenshots/04-add-quantity-modal.png' });
      results.addQuantity.screenshot = 'screenshots/04-add-quantity-modal.png';
      
      await closeModal();
      console.log('Closed modal');
    } else {
      results.addQuantity.error = 'Button not visible';
      console.log('ERROR: Add Quantity button not visible');
    }

    // Re-scroll to ensure buttons visible
    await page.evaluate(() => {
      const rows = document.querySelectorAll('tr');
      if (rows.length > 1) rows[1].scrollIntoView({ block: 'center' });
    });
    await sleep(500);

    // =============================
    // STEP 7: Test Edit (pencil)
    // =============================
    console.log('\n=== STEP 7: Test Edit (pencil) button ===');
    const editBtn = page.locator('button[title="Edit"]').first();
    if (await editBtn.isVisible().catch(() => false)) {
      await editBtn.click();
      results.edit.clicked = true;
      console.log('Clicked Edit button');
      await sleep(2000);
      
      const editModal = await getModalInfo();
      results.edit.modalOpened = editModal.found;
      results.edit.modalContent = editModal.found ? editModal.text : null;
      console.log('Modal:', editModal.found ? 'OPENED' : 'NOT FOUND');
      if (editModal.found) console.log('Modal text:', editModal.text.substring(0, 200));
      
      await page.screenshot({ path: '/home/z/my-project/screenshots/05-edit-modal.png' });
      results.edit.screenshot = 'screenshots/05-edit-modal.png';
      
      await closeModal();
      console.log('Closed modal');
    } else {
      results.edit.error = 'Button not visible';
      console.log('ERROR: Edit button not visible');
    }

    // Re-scroll
    await page.evaluate(() => {
      const rows = document.querySelectorAll('tr');
      if (rows.length > 1) rows[1].scrollIntoView({ block: 'center' });
    });
    await sleep(500);

    // =============================
    // STEP 8: Test History (clock)
    // =============================
    console.log('\n=== STEP 8: Test History (clock) button ===');
    const historyBtn = page.locator('button[title="History"]').first();
    if (await historyBtn.isVisible().catch(() => false)) {
      await historyBtn.click();
      results.history.clicked = true;
      console.log('Clicked History button');
      await sleep(2000);
      
      const histModal = await getModalInfo();
      results.history.modalOpened = histModal.found;
      results.history.modalContent = histModal.found ? histModal.text : null;
      results.history.tabs = histModal.found ? histModal.tabs : [];
      console.log('Modal:', histModal.found ? 'OPENED' : 'NOT FOUND');
      if (histModal.found) {
        console.log('Modal text:', histModal.text.substring(0, 200));
        console.log('Tabs:', histModal.tabs);
      }
      
      await page.screenshot({ path: '/home/z/my-project/screenshots/06-history-modal.png' });
      results.history.screenshot = 'screenshots/06-history-modal.png';
      
      await closeModal();
      console.log('Closed modal');
    } else {
      results.history.error = 'Button not visible';
      console.log('ERROR: History button not visible');
    }

    // Re-scroll
    await page.evaluate(() => {
      const rows = document.querySelectorAll('tr');
      if (rows.length > 1) rows[1].scrollIntoView({ block: 'center' });
    });
    await sleep(500);

    // =============================
    // STEP 9: Test Delete (trash)
    // =============================
    console.log('\n=== STEP 9: Test Delete (trash) button ===');
    const deleteBtn = page.locator('button[title="Delete"]').first();
    if (await deleteBtn.isVisible().catch(() => false)) {
      await deleteBtn.click();
      results.delete.clicked = true;
      console.log('Clicked Delete button');
      await sleep(2000);
      
      const delModal = await getModalInfo();
      results.delete.dialogOpened = delModal.found;
      results.delete.dialogContent = delModal.found ? delModal.text : null;
      console.log('Dialog:', delModal.found ? 'OPENED' : 'NOT FOUND');
      if (delModal.found) {
        console.log('Dialog text:', delModal.text.substring(0, 200));
        console.log('Dialog buttons:', delModal.buttons);
      }
      
      await page.screenshot({ path: '/home/z/my-project/screenshots/07-delete-dialog.png' });
      results.delete.screenshot = 'screenshots/07-delete-dialog.png';
      
      // Cancel the delete
      const cancelBtn = page.locator('[role="dialog"] button:has-text("Cancel"), [role="alertdialog"] button:has-text("Cancel"), [data-state="open"] button:has-text("Cancel")').first();
      if (await cancelBtn.isVisible().catch(() => false)) {
        await cancelBtn.click();
        console.log('Clicked Cancel on delete dialog');
      } else {
        await page.keyboard.press('Escape');
        console.log('Pressed Escape to close');
      }
      await sleep(1000);
    } else {
      results.delete.error = 'Button not visible';
      console.log('ERROR: Delete button not visible');
    }

    // Final screenshot
    console.log('\n=== FINAL ===');
    await page.screenshot({ path: '/home/z/my-project/screenshots/08-final.png' });
    
    // Console errors
    results.consoleErrors = consoleErrors;
    if (consoleErrors.length > 0) {
      console.log('\n=== CONSOLE ERRORS ===');
      consoleErrors.forEach((e, i) => console.log(`  ${i+1}. ${e.substring(0, 150)}`));
    }

    // Print summary
    console.log('\n========================================');
    console.log('           TEST RESULTS SUMMARY');
    console.log('========================================');
    console.log('Login:', results.login);
    console.log('Stock Page:', results.stockPage);
    console.log('---');
    console.log('Add Quantity:', results.addQuantity.clicked ? 'CLICKED' : 'NOT CLICKED', 
                '| Modal:', results.addQuantity.modalOpened ? 'YES' : 'NO');
    if (results.addQuantity.error) console.log('  Error:', results.addQuantity.error);
    if (results.addQuantity.modalContent) console.log('  Modal:', results.addQuantity.modalContent.substring(0, 100));
    
    console.log('Edit:', results.edit.clicked ? 'CLICKED' : 'NOT CLICKED',
                '| Modal:', results.edit.modalOpened ? 'YES' : 'NO');
    if (results.edit.error) console.log('  Error:', results.edit.error);
    if (results.edit.modalContent) console.log('  Modal:', results.edit.modalContent.substring(0, 100));
    
    console.log('History:', results.history.clicked ? 'CLICKED' : 'NOT CLICKED',
                '| Modal:', results.history.modalOpened ? 'YES' : 'NO',
                '| Tabs:', results.history.tabs.length);
    if (results.history.error) console.log('  Error:', results.history.error);
    if (results.history.modalContent) console.log('  Modal:', results.history.modalContent.substring(0, 100));
    if (results.history.tabs.length > 0) console.log('  Tabs found:', results.history.tabs);
    
    console.log('Delete:', results.delete.clicked ? 'CLICKED' : 'NOT CLICKED',
                '| Dialog:', results.delete.dialogOpened ? 'YES' : 'NO');
    if (results.delete.error) console.log('  Error:', results.delete.error);
    if (results.delete.dialogContent) console.log('  Dialog:', results.delete.dialogContent.substring(0, 100));
    
    console.log('Console Errors:', consoleErrors.length);
    console.log('========================================');

    // Save results as JSON
    const fs = require('fs');
    fs.writeFileSync('/home/z/my-project/screenshots/results.json', JSON.stringify(results, null, 2));
    console.log('Results saved to screenshots/results.json');

  } catch(err) {
    console.error('FATAL ERROR:', err.message);
    console.error(err.stack);
    await page.screenshot({ path: '/home/z/my-project/screenshots/error.png' }).catch(() => {});
  } finally {
    stopKeepAlive();
    await browser.close();
    console.log('\nBrowser closed. Test complete.');
  }
}

run().catch(err => {
  console.error('Script error:', err);
  process.exit(1);
});

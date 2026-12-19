// Optional browser test / genuine screenshot capture. Install Playwright first.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';
const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('#status').filter({hasText:/Analyse terminée/}).waitFor({timeout:30000});
  assert.match(await page.locator('#metrics').innerText(),/32/);
  assert.match(await page.locator('#engine-name').innerText(),process.env.DATAPILOT_ENGINE==='python'?/LangGraph/:/Node/);
  await page.locator('#dist-select').selectOption({index:1});
  assert.ok(await page.locator('#distribution .bar-slot').count()>0);
  await page.locator('#file').setInputFiles({name:'test.csv',mimeType:'text/csv',buffer:Buffer.from('city,channel\nTunis,Online\nSousse,Retail')});
  await page.locator('#filename').filter({hasText:/^test\.csv$/}).waitFor({timeout:30000});
  assert.match(await page.locator('#steps').innerText(),/Analyse catégorielle/);
  await page.locator('#file').setInputFiles({name:'invalid.csv',mimeType:'text/csv',buffer:Buffer.from('a,b\n1')});
  await page.locator('#status.error').waitFor({timeout:30000});
  await page.locator('#demo').click();
  await page.locator('#filename').filter({hasText:/^sales_demo\.csv$/}).waitFor({timeout:30000});
  await mkdir('docs',{recursive:true});
  const capture='docs/dashboard.png';await page.screenshot({path:capture,fullPage:true});
  assert.deepEqual(errors,[]);
  console.log(`Browser test passed. Screenshot: ${capture}`);
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}

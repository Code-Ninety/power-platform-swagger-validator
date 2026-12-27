// Opens the built page in the installed Chrome, uses it, and proves that it sends nothing.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const address = pathToFileURL(resolve('dist-page/index.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  const requests: string[] = [];
  const problems: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });

  await page.goto(address);
  await page.getByLabel('Text', { exact: true }).fill('a \nb');
  assert.equal(await page.getByRole('status').textContent(), '1 found.');
  assert.deepEqual(await page.getByRole('listitem').allTextContents(), [
    'Line 1, column 2: Blank at line end',
  ]);
  await page
    .getByLabel('Or open a file')
    .setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') });
  await page.getByText('Nothing found.').waitFor();
  assert.deepEqual(problems, []);
  assert.deepEqual(
    requests.filter((url) => url !== address && !url.startsWith('data:')),
    [],
  );

  // The policy, not only the good will of the script: a request made on purpose is refused.
  const refused = await page.evaluate(`new Promise((done) => {
    document.addEventListener('securitypolicyviolation', (event) => done(event.effectiveDirective));
    setTimeout(done, 5000, 'not refused');
    fetch('https://example.com/').catch(() => {});
  })`);
  assert.equal(refused, 'connect-src');
  console.log('page: works, sent nothing, and its policy refuses a request');
} finally {
  await browser.close();
}

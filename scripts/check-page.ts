// Opens the built page in the installed Chrome, uses it, and proves that it sends nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  const right = readFileSync('test/cases/connector.json', 'utf8');
  const field = page.getByLabel('Your apiDefinition.swagger.json', { exact: true });
  const status = page.getByRole('status');
  const findings = page.getByRole('listitem');
  await field.fill(right.replace('"/v1"', '"v1"').replace('"Parcel Desk"', '"<img src=x>"'));
  await status.getByText('1 error, 0 warnings').waitFor();
  assert.equal(await findings.count(), 1);
  const shown = (await findings.textContent()) ?? '';
  for (const part of ['BasePathNotValid', 'Line ', '"v1"', '"/v1"'])
    assert(shown.includes(part), part);
  assert.equal(
    await findings.getByRole('link', { name: 'BasePathNotValid' }).getAttribute('href'),
    'https://learn.microsoft.com/en-us/connectors/custom-connectors/certification-swagger-validator-rules#properties',
  );
  // The button marks the line in the text.
  await findings.getByRole('button', { name: /^Line \d+$/ }).click();
  // Without DOM types here, the function names the three things it reads.
  const marked = await field.evaluate(
    (area: { value: string; selectionStart: number; selectionEnd: number }) =>
      area.value.slice(area.selectionStart, area.selectionEnd),
  );
  assert.equal(marked, '  "basePath": "v1",');
  await page.getByLabel('Or open a file').setInputFiles({
    name: 'apiDefinition.swagger.json',
    mimeType: 'application/json',
    buffer: Buffer.from(right),
  });
  await status.getByText('No errors, no warnings').waitFor();
  assert.equal(await page.locator('img').count(), 0);
  // What is not checked can be read on the page.
  await page.getByText('36 rules are not checked').click();
  await page.getByText('SchemaTooDeep').waitFor();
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

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { driver, signIn, css, By, until, BASE, TOKEN, BROWSER } from './helpers.js';

describe(`Selenium (${BROWSER}) - signed out`, () => {
  let d;
  before(async () => { d = await driver(); });
  after(async () => { await d.quit(); });

  it('protected URL redirects to /login', async () => {
    await d.get(BASE + '/wms-trans/reports/summary');
    await d.wait(until.urlContains('/login'), 10000);
  });

  it('empty submit shows both field errors', async () => {
    await d.get(BASE + '/login');
    await (await css(d, 'button[type=submit]')).click();
    const body = await d.wait(until.elementLocated(By.css('body')), 5000);
    await d.wait(async () => /Enter your username/.test(await body.getText()) && /Enter your password/.test(await body.getText()), 5000);
  });

  it('password input is masked', async () => {
    const el = await css(d, 'input[name=password]');
    assert.equal(await el.getAttribute('type'), 'password');
  });

  it('wrong login is refused and stays on /login', async () => {
    // A deliberately wrong, made-up user so no real account can be locked.
    await d.get(BASE + '/login');
    await (await css(d, 'input[name=username]')).sendKeys('e2e_no_such_user');
    await (await css(d, 'input[name=password]')).sendKeys('wrong-password-123');
    await (await css(d, 'button[type=submit]')).click();
    await d.sleep(2500);
    assert.match(await d.getCurrentUrl(), /\/login/);
  });
});

describe(`Selenium (${BROWSER}) - signed in`, { skip: !TOKEN && 'E2E_TOKEN not set' }, () => {
  let d;
  before(async () => { d = await driver(); await signIn(d); });
  after(async () => { await d.quit(); });

  it('dashboard greets the user', async () => {
    await d.get(BASE + '/dashboard');
    const h = await css(d, 'h1');
    await d.wait(async () => /good (morning|afternoon|evening)/i.test(await h.getText()), 15000);
  });

  it('every sidebar group starts folded', async () => {
    await d.get(BASE + '/wms-trans/reports/summary');
    await css(d, '.section-menu__group');
    const groups = await d.findElements(By.css('.section-menu__group'));
    assert.ok(groups.length >= 7, `groups: ${groups.length}`);
    for (const g of groups) assert.equal(await g.getAttribute('aria-expanded'), 'false');
    await groups[0].click();
    await d.wait(async () => (await groups[0].getAttribute('aria-expanded')) === 'true', 3000);
  });

  it('Van Purchase Order list shows rows', async () => {
    await d.get(BASE + '/wms-trans/van/purchase-order');
    await css(d, 'tbody tr');
    assert.ok((await d.findElements(By.css('tbody tr'))).length > 0);
  });

  it('Van Detail Report search returns rows and a totals row', async () => {
    await d.get(BASE + '/wms-trans/van/detail-report');
    await (await css(d, 'button[type=submit]')).click();
    await css(d, 'tbody tr');
    await css(d, 'tfoot');
  });

  it('Blank Sorting Bill: empty and unknown bill messages', async () => {
    await d.get(BASE + '/wms-trans/print/purchase/blank-sorting-bill');
    const dl = await d.wait(until.elementLocated(By.xpath("//button[starts-with(normalize-space(.),'Download')]")), 15000);
    await dl.click();
    const alert = await css(d, '.alert');
    await d.wait(async () => /Enter the bill number/.test(await alert.getText()), 5000);
    await (await css(d, '#bp-no')).sendKeys('ZZ/NOPE/0000');
    await dl.click();
    await d.wait(async () => /not found/.test(await (await css(d, '.alert')).getText()), 8000);
  });

  it('phone width (375px): no sideways scrolling on the dashboard', async () => {
    await d.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await d.get(BASE + '/dashboard');
    await css(d, 'main');
    await d.sleep(1500);
    const w = await d.executeScript('return document.documentElement.scrollWidth');
    assert.ok(w <= 380, `page is ${w}px wide`);
    await d.sendDevToolsCommand('Emulation.clearDeviceMetricsOverride', {});
  });

  it('sign out returns to /login', async () => {
    await d.get(BASE + '/dashboard');
    await (await d.wait(until.elementLocated(By.xpath("//button[normalize-space(.)='Sign out' or @aria-label='Sign out']")), 15000)).click();
    await d.wait(until.urlContains('/login'), 8000);
    assert.equal(await d.executeScript('return localStorage.getItem("claritas_token")'), null);
  });
});

import { Builder, By, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import edge from 'selenium-webdriver/edge.js';

export const BASE = process.env.E2E_BASE_URL || 'http://localhost:5174';
export const TOKEN = process.env.E2E_TOKEN;
export const BROWSER = process.env.SE_BROWSER || 'chrome'; // chrome | MicrosoftEdge

export async function driver(width = 1366, height = 850) {
  const b = new Builder().forBrowser(BROWSER);
  if (BROWSER === 'chrome') b.setChromeOptions(new chrome.Options().addArguments('--headless=new', `--window-size=${width},${height}`));
  else b.setEdgeOptions(new edge.Options().addArguments('--headless=new', `--window-size=${width},${height}`));
  return b.build();
}

/** Put the session token in localStorage (needs a page of the same origin first). */
export async function signIn(d) {
  await d.get(BASE + '/login');
  await d.executeScript('localStorage.setItem("claritas_token", arguments[0])', TOKEN);
}

export const css = (d, sel, ms = 15000) => d.wait(until.elementLocated(By.css(sel)), ms);
export { By, until };

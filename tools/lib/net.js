'use strict';

const UA = 'Mozilla/5.0 (compatible; copilot-agentic-platform-build/1.0)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET with timeout, retry on 429/5xx/network errors and redirect following. */
async function get(url, { timeoutMs = 25000, retries = 2, accept = 'text/html,application/json;q=0.9' } = {}) {
  let lastErr = new Error('request failed');
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: ctl.signal,
        headers: { 'user-agent': UA, accept, 'accept-language': 'en-US,en;q=0.9' },
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}`);
        await sleep(900 * (attempt + 1));
        continue;
      }
      const text = await res.text();
      return { status: res.status, url: res.url, text };
    } catch (err) {
      lastErr = err;
      await sleep(700 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

module.exports = { get, sleep };

'use strict';

const dns = require('dns').promises;
const net = require('net');

const UA = 'Mozilla/5.0 (compatible; copilot-agentic-platform-build/1.0)';
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Raised for requests the tools refuse to make. These are never retried. */
class BlockedUrlError extends Error {}

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other addresses that are not on the public internet. */
function isPrivateAddress(address) {
  const ip = String(address).toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    const dotted = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (dotted) return isPrivateAddress(dotted[1]);
    const hex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || ip.startsWith('ff');
  }
  return false;
}

/**
 * Throws BlockedUrlError unless `raw` is an https URL, without credentials, to a named public host (and, when `hosts` is
 * given, one of those hosts). The host's DNS answers must all be public addresses.
 */
async function assertPublicUrl(raw, { hosts, lookup = dns.lookup } = {}) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new BlockedUrlError(`invalid URL: ${raw}`);
  }
  if (u.protocol !== 'https:') throw new BlockedUrlError(`blocked, https only: ${raw}`);
  if (u.username || u.password) throw new BlockedUrlError(`blocked, credentials in the URL: ${u.origin}`);
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (hosts && !hosts.includes(host)) throw new BlockedUrlError(`blocked, host not allowed: ${host}`);
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) throw new BlockedUrlError(`blocked, IP address instead of a host name: ${host}`);
  if (!host.includes('.') || /\.(localhost|local|internal|lan|home|corp)$/.test(host)) throw new BlockedUrlError(`blocked, not a public host name: ${host}`);
  let answers;
  try {
    answers = await lookup(host, { all: true });
  } catch (err) {
    throw new Error(`cannot resolve ${host}: ${err.code || err.message}`);
  }
  if (!answers.length || answers.some((a) => isPrivateAddress(a.address))) throw new BlockedUrlError(`blocked, ${host} resolves to a non-public address`);
  return u;
}

async function readLimited(res, limit) {
  const declared = Number(res.headers.get('content-length'));
  if (declared > limit) throw new BlockedUrlError(`response too large (${declared} bytes)`);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body || []) {
    size += chunk.length;
    if (size > limit) {
      await res.body.cancel();
      throw new BlockedUrlError(`response too large (over ${limit} bytes)`);
    }
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8').decode(Buffer.concat(chunks));
}

/** One request with the redirect chain followed by hand, so every hop is checked before it is requested. */
async function fetchChain(url, { signal, headers, hosts, lookup }) {
  let current = url;
  for (let hop = 0; ; hop += 1) {
    await assertPublicUrl(current, { hosts, lookup });
    const res = await fetch(current, { redirect: 'manual', signal, headers });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= MAX_REDIRECTS) throw new BlockedUrlError(`too many redirects from ${url}`);
      await res.body?.cancel();
      current = new URL(location, current).toString();
      continue;
    }
    return { res, url: current };
  }
}

/**
 * GET with timeout, retry on 429/5xx/network errors, and redirects followed hop by hop. Only https URLs to public host
 * names are requested (see assertPublicUrl), and a response is capped at 8 MB. Pass `hosts` to allow only those host names.
 */
async function get(url, { timeoutMs = 25000, retries = 2, accept = 'text/html,application/json;q=0.9', hosts, lookup } = {}) {
  let lastErr = new Error('request failed');
  const headers = { 'user-agent': UA, accept, 'accept-language': 'en-US,en;q=0.9' };
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const { res, url: finalUrl } = await fetchChain(url, { signal: ctl.signal, headers, hosts, lookup });
      if (res.status === 429 || res.status >= 500) {
        await res.body?.cancel();
        lastErr = new Error(`HTTP ${res.status}`);
        await sleep(900 * (attempt + 1));
        continue;
      }
      return { status: res.status, url: finalUrl, text: await readLimited(res, MAX_BYTES) };
    } catch (err) {
      if (err instanceof BlockedUrlError) throw err;
      lastErr = err;
      await sleep(700 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

module.exports = { get, sleep, assertPublicUrl, isPrivateAddress, BlockedUrlError };

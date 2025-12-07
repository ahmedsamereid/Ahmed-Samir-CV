
// lib/utils.js
// Utility helpers: IP extraction, GeoIP, throttling, HTML escaping, and time formatting for Egypt.

const crypto = require('crypto');
const https = require('https');
const { URL } = require('url');

/** Email throttling (by IP) via ENV */
const throttleEnabled = String(process.env.EMAIL_THROTTLE_ENABLED || 'false').toLowerCase() === 'true';
const THROTTLE_MS = (parseInt(process.env.EMAIL_THROTTLE_MINUTES || '10', 10) || 10) * 60 * 1000;
const throttleMap = new Map();

/** Decide if we should send for a given IP now (respects throttling window) */
function shouldSendForIp(ip) {
  if (!ip) return true;
  if (!throttleEnabled) return true;
  const last = throttleMap.get(ip);
  const now = Date.now();
  if (!last || (now - last) > THROTTLE_MS) {
    throttleMap.set(ip, now);
    return true;
  }
  return false;
}

/** Private/local IP checks */
function isPrivateIP(ip) {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1') return true;
  return (
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('172.16.') || ip.startsWith('172.17.') || ip.startsWith('172.18.') || ip.startsWith('172.19.') ||
    ip.startsWith('172.20.') || ip.startsWith('172.21.') || ip.startsWith('172.22.') || ip.startsWith('172.23.') ||
    ip.startsWith('172.24.') || ip.startsWith('172.25.') || ip.startsWith('172.26.') || ip.startsWith('172.27.') ||
    ip.startsWith('172.28.') || ip.startsWith('172.29.') || ip.startsWith('172.30.') || ip.startsWith('172.31.')
  );
}

/** Normalize X-Forwarded-For and IPv6-mapped addresses */
function normalizeIP(ip) {
  if (!ip) return '';
  ip = ip.replace('::ffff:', '').trim();
  if (ip.includes(',')) ip = ip.split(',')[0].trim();
  return ip;
}

/** Format Egypt time string with GMT offset, e.g., "2025-12-07 22:58:56 GMT+02:00" */
function formatEgyptTime(date = new Date()) {
  // Parts formatted in Africa/Cairo
  const fmt = new Intl.DateTimeFormat('en-EG', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  });
  const parts = fmt.formatToParts(date).reduce((acc, p) => (acc[p.type] = p.value, acc), {});

  // Compute current offset of Africa/Cairo vs UTC (in minutes)
  const egyptLocal = new Date(date.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const utcLocal   = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMin  = Math.round((egyptLocal.getTime() - utcLocal.getTime()) / 60000);

  const sign = offsetMin >= 0 ? '+' : '-';
  const abs  = Math.abs(offsetMin);
  const hh   = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm   = String(abs % 60).padStart(2, '0');

  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} GMT${sign}${hh}:${mm}`;
}

/** Build visit context (IP/URL/UA/time) */
function getVisitContext(req) {
  const rawIP = req.headers['x-forwarded-for'] || req.ip || req.socket?.remoteAddress;
  const clientIP = normalizeIP(rawIP);

  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const hostHeader = req.headers.host || 'localhost';
  let host = hostHeader; let headerPort = null;
  if (hostHeader.includes(':')) { const [h, p] = hostHeader.split(':'); host = h; headerPort = p; }

  const xfPort = req.headers['x-forwarded-port'] ? String(req.headers['x-forwarded-port']) : null;
  const defaultPort = proto === 'https' ? '443' : '3000';
  const serverPort = xfPort || headerPort || defaultPort;

  const path = req.originalUrl || req.url || '/';
  const referer = (req.get?.('referer') || req.get?.('referrer') || 'unknown');
  const ua = (req.get?.('user-agent') || 'Unknown');

  const fullUrl = `${proto}://${host}${ (serverPort !== '80' && serverPort !== '443') ? `:${serverPort}` : '' }${path}`;

  const now       = new Date();
  const timeUTC   = now.toISOString();       // reference
  const timeEgypt = formatEgyptTime(now);    // local Egypt

  return { clientIP, proto, host, serverPort, path, referer, ua, fullUrl, timeUTC, timeEgypt };
}

/** Simple HTTPS GET JSON (fallback if global fetch is unavailable) */
function httpsGetJson(url, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(url);
      const opts = { hostname: u.hostname, path: u.pathname + (u.search || ''), method: 'GET',
        headers: { 'User-Agent': 'node.js', Accept: 'application/json' } };
      const req = https.request(opts, (res) => {
        let raw = ''; res.setEncoding('utf8');
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try { resolve(JSON.parse(raw || '{}')); } catch (e) { reject(new Error('Invalid JSON')); }
        });
      });
      req.on('error', (err) => reject(err));
      req.setTimeout(timeoutMs, () => { req.destroy(new Error('Timeout')); });
      req.end();
    } catch (err) { reject(err); }
  });
}

/** Fetch GeoIP from ipapi.co */
async function getGeoData(ip) {
  try {
    if (isPrivateIP(ip)) {
      return { country: 'Local Network', country_code: 'LAN', region: 'Local', city: 'Local', org: 'Local', latitude: null, longitude: null };
    }
    const url = `https://ipapi.co/${encodeURIComponent(ip)}/json/`;
    let data = null;
    if (typeof fetch === 'function') {
      const res = await fetch(url, { headers: { 'User-Agent': 'node.js' } });
      data = await res.json().catch(() => null);
    } else {
      data = await httpsGetJson(url, 5000).catch(() => null);
    }
    if (!data || Object.keys(data).length === 0) throw new Error('Empty geo response');
    return {
      country: data.country_name || 'Unknown',
      country_code: data.country || 'XX',
      region: data.region || data.region_code || 'Unknown',
      city: data.city || 'Unknown',
      org: data.org || data.asn || data.org_name || 'Unknown ISP',
      latitude: data.latitude || data.lat || (data.loc ? data.loc.split(',')[0] : null) || null,
      longitude: data.longitude || data.lon || (data.loc ? data.loc.split(',')[1] : null) || null,
    };
  } catch (err) {
    console.error('GeoIP error:', err.message || err);
    return { country: 'Unknown', country_code: 'XX', region: 'Unknown', city: 'Unknown', org: 'Unknown', latitude: null, longitude: null };
  }
}

/** HTML escape to prevent injection in emails */
function escapeHTML(str) {
  if (str === null || str === undefined) return '-';
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/\"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

module.exports = {
  getVisitContext,
  escapeHTML,
  shouldSendForIp,
  getGeoData
};

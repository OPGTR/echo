'use strict'
// Écho's diagnostic: what the sources' extensions say and do while a song downloads
// (their own log lines, the web requests they make, each source tried and why it
// failed), kept in memory only, for the Diagnostic screen in Réglages. Nothing leaves
// the phone unless you copy the report yourself.
const https = require('https')

const MAX = 600
const events = []
const lines = []

/** No secrets in the report: values after token=, key=…, and long opaque strings. */
function redact(text, max = 500) {
  return String(text ?? '')
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 …')
    .replace(/((?:token|key|secret|password|passwd|cookie|session|signature|sig|code|arl|sid)["']?\s*[=:]\s*["']?)[^&\s"',}]+/gi, '$1…')
    .replace(/(authorization["']?\s*[=:]\s*["']?)(?!(?:Bearer|Basic)\s)[^&\s"',}]+/gi, '$1…')
    .replace(/[A-Za-z0-9+/_=-]{40,}/g, '…')
    .slice(0, max)
}

function record(kind, data = {}) {
  events.push({ t: Date.now(), kind, ...data })
  if (events.length > MAX) events.shift()
}
function logLine(line) {
  lines.push({ t: Date.now(), line: redact(line, 600) })
  if (lines.length > 150) lines.shift()
}
function clear() { events.length = 0; lines.length = 0 }
function snapshot() { return { events: events.slice(), lines: lines.slice() } }

/** Is the internet there, and the services the sources need? (status and time, nothing else) */
const HOSTS = [
  ['Deezer (catalogue)', 'api.deezer.com', '/infos'],
  ['Deezer (site)', 'www.deezer.com', '/'],
  ['YouTube Music', 'music.youtube.com', '/'],
  ['YouTube', 'www.youtube.com', '/generate_204'],
  ['GitHub', 'api.github.com', '/'],
  ['Google', 'www.google.com', '/generate_204'],
]
function ping(name, host, path) {
  return new Promise(resolve => {
    const t0 = Date.now()
    const done = (status, error) => resolve({ name, host, status: status || null, ms: Date.now() - t0, error: error ? String(error.message || error).slice(0, 120) : null })
    try {
      const req = https.get({ host, path, timeout: 8000, headers: { 'user-agent': 'Echo-diagnostic/1.0' } }, res => { res.resume(); done(res.statusCode) })
      req.on('timeout', () => req.destroy(new Error('timeout (8 s)')))
      req.on('error', e => done(0, e))
    } catch (e) { done(0, e) }
  })
}
async function pingAll() { return Promise.all(HOSTS.map(([name, host, path]) => ping(name, host, path))) }

module.exports = { record, logLine, clear, snapshot, redact, pingAll }

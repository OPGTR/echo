// Diagnostic: what Écho's sources did and said, to understand a failing download.
// Everything is read from the phone's server and stays on the phone until you copy it.
import React, { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../store'
import Back from '../components/Back'
import { engineReport } from '../native'
import { reportText } from './Settings'
import { t } from '../i18n'
import { version } from '../version'

const clock = ms => new Date(ms).toTimeString().slice(0, 8)

function eventLine(e) {
  const at = clock(e.t)
  if (e.kind === 'http') return `${at}  ${e.method} ${e.where}  ${e.error ? `✗ ${e.error}` : e.status}  ${e.ms} ms`
  if (e.kind === 'ext') return `${at}  [${e.addon}] ${e.msg}`
  if (e.retry) return `${at}  ↻ ${t('nouvel essai')} ${e.retry}/3 : ${e.title || ''}`
  if (e.start) return `${at}  ▶ ${e.artist} – ${e.title} (Deezer ${e.deezer})  ${e.chain}`
  if (e.ok) return `${at}  ✓ ${e.source}`
  return `${at}  ✗ ${e.source}${e.quality ? ` (${e.quality})` : ''}  ${e.ms} ms : ${e.error}`
}

export function debugText(d, net, engine) {
  const out = []
  out.push(`Écho ${version} · serveur ${d.version} · Node ${d.node} · ${d.platform}`)
  out.push(`${t('Mémoire')} : ${d.memory_mb.rss} Mo (${t('tas')} ${d.memory_mb.heap} Mo) · ${t('en marche depuis')} ${Math.round(d.uptime / 60)} min · ${t('Qualité')} : ${d.quality}`)
  out.push('', `${t('Sources')} :`)
  for (const s of d.sources) out.push(`  ${s.name} : ${!s.installed ? t('pas installée') : s.enabled ? (s.ready ? t('active') : t('à vérifier')) : t('désactivée')}${s.version ? ` v${s.version}` : ''}`)
  if (net) {
    out.push('', `${t('Connexion')} :`)
    for (const n of net) out.push(`  ${n.name} : ${n.error ? `✗ ${n.error}` : n.status} (${n.ms} ms)`)
  }
  out.push('', `${t('Téléchargements récents')} :`)
  for (const j of d.downloads.slice(0, 15)) {
    out.push(`  ${j.artist} – ${j.title} · ${j.status}${j.message ? ` · ${j.message}` : ''}`)
    if (j.error) out.push(...String(j.error).split('\n').map(l => `      ${l}`))
  }
  out.push('', `${t('Traces des sources')} (${d.events.length}) :`)
  out.push(...d.events.slice(-120).map(eventLine))
  out.push('', `${t('Journal du serveur')} :`)
  out.push(...d.lines.slice(-60).map(l => `${clock(l.t)}  ${l.line}`))
  if (engine) out.push('', `${t('Moteur')} :`, reportText(engine, []))
  return out.join('\n')
}

export default function DebugScreen() {
  const [data, setData] = useState(null)
  const [net, setNet] = useState(null)
  const [engine, setEngine] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const toast = useApp(s => s.toast)

  const load = async () => {
    try { setData(await api.debug()); setFailed('') } catch (e) { setFailed(String(e?.message || e)) }
    setEngine(await engineReport())
  }
  useEffect(() => { load() }, [])

  const test = async () => {
    setBusy(true)
    try { setNet(await api.debugPing()) } catch (e) { toast(t('Test impossible : {e}', { e: String(e?.message || e) })) }
    setBusy(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(debugText(data, net, engine)); toast(t('Rapport copié')) } catch { toast(t('Copie impossible')) }
  }
  const clear = async () => { await api.debugClear().catch(() => {}); load() }

  return (
    <div className="page">
      <Back />
      <div className="page-head" style={{ paddingTop: 0 }}><h1>{t('Diagnostic')}</h1></div>
      <p className="note" style={{ marginTop: 0 }}>{t('Ce que les sources ont fait et dit pendant tes téléchargements. Rien ne quitte le téléphone : copie le rapport pour l’envoyer. Les mots de passe et jetons sont masqués.')}</p>
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button type="button" className="btn primary" onClick={copy} disabled={!data}>{t('Copier le rapport')}</button>
        <button type="button" className="btn" onClick={test} disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : t('Tester la connexion')}</button>
        <button type="button" className="btn quiet" onClick={load}>{t('Actualiser')}</button>
        <button type="button" className="btn quiet" onClick={clear}>{t('Effacer les traces')}</button>
      </div>
      {failed && <p className="note" style={{ color: 'var(--danger, #ef6a6a)' }}>{failed}</p>}
      {!data && !failed && <p className="note"><Loader2 size={16} className="spin" /></p>}
      {data && (
        <pre style={{ marginTop: 16, fontSize: 11, lineHeight: 1.45, color: 'var(--muted)', background: 'var(--deep)', padding: 12, borderRadius: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'text' }}>{debugText(data, net, engine)}</pre>
      )}
    </div>
  )
}

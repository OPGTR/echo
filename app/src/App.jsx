import React, { useEffect, useState } from 'react'
import { useApp, watchDownloads } from './store'
import { usePlayer, openFull, restoreSession } from './player'
import { api, setServer } from './api'
import { connectServer, serverLogs, engineReport, storagePaths, onBackButton, minimize, onResume } from './native'
import Home, { MixScreen } from './screens/Home'
import Search, { CatalogueAlbum, CatalogueArtist } from './screens/Search'
import Library, { LocalAlbum, LocalArtist, FollowsScreen } from './screens/Library'
import { Downloads, Onboarding, Startup } from './screens/Settings'
import Playlists, { PlaylistScreen, ImportScreen, MixCreate, LikedScreen, AddSongs, CoverPicker } from './screens/Playlists'
import DebugScreen from './screens/Debug'
import { SettingsHome, ThemeScreen, EqualizerScreen, EqSongScreen, QualityScreen, AudioTest, SourcesScreen, FoldersScreen, StartScreen, UpdateScreen, DislikesScreen } from './screens/Preferences'
import { DEFAULT_PREFS } from './store'
import { applyTheme } from './theme'
import { applyEqualizer } from './player'
import { appInfo } from './native'
import { TabBar, MiniPlayer, FullPlayer, ActionSheet, Dialog, Toasts, SelectionBar } from './components/Chrome'

function Screen() {
  const tab = useApp(s => s.tab)
  const top = useApp(s => s.stack[s.stack.length - 1])
  if (top) {
    switch (top.type) {
      case 'mix': return <MixScreen key={top.mix.id} mix={top.mix} />
      case 'catalogue-album': return <CatalogueAlbum key={top.id} id={top.id} />
      case 'catalogue-artist': return <CatalogueArtist key={top.id} id={top.id} />
      case 'album': return <LocalAlbum key={top.album + top.artist} album={top.album} artist={top.artist} />
      case 'artist': return <LocalArtist key={top.name} name={top.name} />
      case 'downloads': return <Downloads />
      case 'settings': return <SettingsHome />
      case 'theme': return <ThemeScreen focus={top.focus} />
      case 'equalizer': return <EqualizerScreen />
      case 'eq-song': return <EqSongScreen />
      case 'quality': return <QualityScreen />
      case 'audio-test': return <AudioTest />
      case 'sources': return <SourcesScreen focus={top.focus} verify={!!top.verify} />
      case 'folders': return <FoldersScreen />
      case 'start': return <StartScreen />
      case 'update': return <UpdateScreen />
      case 'debug': return <DebugScreen />
      case 'playlist': return <PlaylistScreen key={top.id} id={top.id} />
      case 'liked': return <LikedScreen />
      case 'add-songs': return <AddSongs id={top.id} />
      case 'import': return <ImportScreen />
      case 'mix-create': return <MixCreate />
      case 'dislikes': return <DislikesScreen />
      case 'follows': return <FollowsScreen />
      case 'cover': return <CoverPicker id={top.id} />
      default: return null
    }
  }
  if (tab === 'search') return <Search />
  if (tab === 'playlists') return <Playlists />
  if (tab === 'library') return <Library />
  return <Home />
}

// Tests drive navigation through this (browser only).
if (typeof window !== 'undefined' && !window.Capacitor?.isNativePlatform?.()) window.__echo = { open: s => useApp.getState().open(s), setTab: t => useApp.getState().setTab(t), closeSheet: () => useApp.getState().closeSheet() }

export default function App() {
  const [phase, setPhase] = useState('starting') // starting | onboarding | ready | failed
  const [error, setError] = useState('')
  const [logs, setLogs] = useState([])
  const [report, setReport] = useState(null)

  const start = async () => {
    const begun = Date.now()
    setPhase('starting'); setError('')
    try {
      setServer(await connectServer())
      const paths = await storagePaths()
      const settings = await api.platform({ musicDir: paths.musicDir, mediaDir: paths.mediaDir })
      watchDownloads()
      useApp.getState().refreshSource()
      // Your choices: theme, equalizer, start page, sections.
      const saved = await api.prefs().catch(() => ({}))
      const prefs = { ...DEFAULT_PREFS, ...saved, sections: { ...DEFAULT_PREFS.sections, ...(saved.sections || {}) }, eq: { ...DEFAULT_PREFS.eq, ...(saved.eq || {}) } }
      useApp.setState({ prefs, tab: prefs.startTab || 'home' })
      applyTheme(prefs)
      applyEqualizer(prefs.eq)
      restoreSession()
      // Long enough to read the sentence of the start screen.
      const left = 2200 - (Date.now() - begun)
      if (left > 0) await new Promise(r => setTimeout(r, left))
      setPhase(settings.onboarded ? 'ready' : 'onboarding')
      // In the background: new releases of artists you follow, a new version of Écho.
      useApp.getState().refreshFollows()
      // A source whose check expired is checked again, quietly.
      api.checkSources().then(() => useApp.getState().refreshSource()).catch(() => {})
      appInfo().then(async info => {
        useApp.setState({ appBuild: Number(info.build) || 0 })
        try { useApp.setState({ update: await api.update(Number(info.build) || 0) }) } catch {}
      })
    } catch (e) {
      setError(e.message || String(e))
      setLogs(await serverLogs().catch(() => []))
      setReport(await engineReport())
      setPhase('failed')
    }
  }
  useEffect(() => { start() }, [])

  // The phone's back button: close what's open, go back, else leave Écho in
  // the background (the music keeps playing).
  useEffect(() => {
    let off = () => {}
    onBackButton(() => {
      if (usePlayer.getState().fullOpen) { openFull(false); return }
      if (!useApp.getState().back()) minimize()
    }).then(fn => { off = fn })
    return () => off()
  }, [])
  // Back in Écho: new files may have arrived (USB, another app).
  useEffect(() => {
    let off = () => {}
    onResume(() => {
      if (phase !== 'ready') return
      api.scan().then(() => setTimeout(() => useApp.getState().libraryChanged(), 4000)).catch(() => {})
      if (useApp.getState().prefs.theme === 'material') applyTheme(useApp.getState().prefs)
    }).then(fn => { off = fn })
    return () => off()
  }, [phase])

  // Pages scroll back to the top when they change.
  const top = useApp(s => s.stack.length + ':' + s.tab)
  useEffect(() => { document.querySelector('.page')?.scrollTo(0, 0) }, [top])

  // The dock (mini player, tabs) floats over the page in some themes: the
  // page keeps room for it at the end.
  const dockRef = React.useRef(null)
  useEffect(() => {
    const el = dockRef.current
    if (!el || !window.ResizeObserver) return
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${Math.ceil(el.getBoundingClientRect().height)}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [phase])
  // Some screens are a step to finish (create a mix): no tabs under them.
  const focused = useApp(s => !!s.selection || ['mix-create', 'add-songs', 'cover'].includes(s.stack[s.stack.length - 1]?.type))

  if (phase === 'starting' || phase === 'failed') return <Startup error={phase === 'failed' ? error : ''} logs={logs} report={report} onRetry={start} />
  if (phase === 'onboarding') return <Onboarding onDone={() => setPhase('ready')} />
  return (
    <div className="app">
      <Screen />
      <div className="dock" ref={dockRef} hidden={focused}>
        <MiniPlayer />
        <TabBar />
      </div>
      <SelectionBar />
      <FullPlayer />
      <ActionSheet />
      <Dialog />
      <Toasts />
    </div>
  )
}

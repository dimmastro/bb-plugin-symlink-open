import {useEffect, useRef, useState} from 'react'
import {
  experimental_usePanelTabs, experimental_useAppPanel, experimental_FilePreview as FilePreview,
  definePluginApp, useBbNavigate, useRpc,
  type ExperimentalThreadHeaderRowProps, type ExperimentalThreadActionTabProps
} from '@get-bb/plugin-sdk/app'
import type {rpcContract} from './server'

// Явный обработчик не даёт сторонним файловым менеджерам повторно выбирать корень.
const previewId = 'native-preview'
const tab = {id: 'open-path', context: {kind: 'thread'}, availability: 'action'} as const
type ExternalFile = {path: string, hostId: string, folder?: string}
const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause)

type TabDetail = ReturnType<typeof experimental_usePanelTabs>['tabs'][number]['detail']

// bb передаёт пути штатных вкладок напрямую, а у файловых обработчиков
// (включая File Manager) хранит путь и источник в параметрах вкладки.
function filePathOf(detail: TabDetail | undefined, environmentId?: string) {
  if (detail?.kind === 'file') return detail.path
  if (detail?.kind !== 'plugin' || !detail.tab.id.startsWith('file-opener:') ||
      detail.pluginId === 'symlink-open') return null
  const params = detail.params
  if (!params || typeof params !== 'object' || Array.isArray(params) ||
      typeof params.path !== 'string') return null
  const source = params.source
  if (!source || typeof source !== 'object' || Array.isArray(source) ||
      (source.kind !== 'workspace' && source.kind !== 'host')) return null
  if (environmentId && source.environmentId && source.environmentId !== environmentId)
    return null
  return params.path
}

function useOpen() {
  const panel = experimental_useAppPanel()
  const navigate = useBbNavigate()
  return (file: ExternalFile) => {
    const {path, hostId} = file
    // Если bb уже открыл этот путь в File Manager, повторный запрос может
    // просто выбрать ту же вкладку с ошибкой. Показываем цель в отдельной панели.
    const existing = panel.getTabs().tabs.some(t => filePathOf(t.detail) === path)
    const accepted = !existing && navigate.experimental_openFilePreview({
      opener: previewId, target: {kind: 'host', hostId, path}, location: null
    })
    if (!accepted && !panel.openTab({
      tab, title: path.split(/[/\\]/).pop(), params: {path, hostId}
    })) throw Error('bb не принял запрос открытия файла')
  }
}

function ConfirmLink({file, environmentId, onChange}: {
  file: ExternalFile, environmentId: string, onChange?: (dirs: string[]) => void
}) {
  const open = useOpen()
  const rpc = useRpc<typeof rpcContract>()
  const [error, setError] = useState('')
  async function accept(remember: boolean) {
    try {
      if (remember && file.folder) {
        const dirs = await rpc.call('folders', {environmentId, add: file.folder})
        onChange?.(dirs)
      }
      open(file)
    } catch (cause) { setError(message(cause)) }
  }
  return <div className="flex flex-col gap-2 p-2 break-all">
    <span>{file.path}</span>
    <button className="rounded border p-2" onClick={() => void accept(false)}>Открыть один раз</button>
    {file.folder && <button className="rounded border p-2" onClick={() => void accept(true)}>
      Доверять папке и открыть — {file.folder}
    </button>}
    {error && <p role="alert">{error}</p>}
  </div>
}

function OpenPath({environment, params}: ExperimentalThreadActionTabProps) {
  if (params && typeof params === 'object' && !Array.isArray(params) &&
      typeof params.path === 'string' && typeof params.hostId === 'string') {
    return <FilePreview target={{kind: 'host', path: params.path, hostId: params.hostId}}
      renderPreview={({content}) => <pre className="overflow-auto h-full">{content}</pre>}/>
  }
  return environment ? <FolderSettings key={environment.id} environmentId={environment.id}/> : null
}

function FolderSettings({environmentId}: {environmentId: string}) {
  const rpc = useRpc<typeof rpcContract>()
  const navigate = useBbNavigate()
  const open = useOpen()
  const [path, setPath] = useState('')
  const [folder, setFolder] = useState('')
  const [dirs, setDirs] = useState<string[]>([])
  const [pending, setPending] = useState<ExternalFile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    rpc.call('folders', {environmentId}).then(list => {
      if (active) setDirs(list)
    }, e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [environmentId, rpc])
  async function act(change?: {add?: string, remove?: string}) {
    if (busy) return
    setBusy(true)
    setPending(null)
    setError('')
    try {
      if (change) {
        setDirs(await rpc.call('folders', {environmentId, ...change}))
        setFolder('')
        return
      }
      const result = await rpc.call('resolve_path', {path, environmentId})
      if (!result) throw Error('Путь вне проекта')
      if (result.kind === 'confirm') return setPending(result)
      if (result.kind === 'host') return open(result)
      if (!navigate.experimental_openFilePreview({
        target: {kind: 'workspace', environmentId, path: result.path}, location: null, opener: previewId
      })) setError('bb не принял запрос открытия')
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }
  return <div className="flex flex-col gap-3 p-3">
    <strong>Доверенные папки проекта</strong>
    <p>Открывать файлы из этих папок по обычному клику. Список действует только в Symlink Open на этой машине.</p>
    {dirs.map(dir => <div key={dir} className="flex items-center gap-3">
      <span className="break-all">{dir}</span>
      <button disabled={busy} onClick={() => void act({remove: dir})}>Забыть</button>
    </div>)}
    <form className="flex flex-col gap-2" onSubmit={e => {e.preventDefault(); void act({add: folder})}}>
      <input aria-label="Папка" className="rounded border p-2" value={folder} disabled={busy}
        onChange={e => setFolder(e.target.value)} placeholder="Абсолютный путь к папке"/>
      <button className="rounded border p-2" disabled={busy || !folder.trim()}>Добавить папку</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <form className="flex flex-col gap-2" onSubmit={e => {e.preventDefault(); void act()}}>
      <label htmlFor="file-path">Открыть по пути</label>
      <input id="file-path" className="rounded border p-2" value={path} disabled={busy}
        onChange={e => {setPending(null); setPath(e.target.value)}} placeholder="data/…" />
      <button className="rounded border p-2" disabled={busy || !path.trim()}>Открыть</button>
    </form>
    {pending && <ConfirmLink file={pending} environmentId={environmentId} onChange={setDirs}/>}
  </div>
}

// Вкладки bb уже содержат путь. Расширение файла здесь не требуется.
function FollowLinks({environment, threadId}: ExperimentalThreadHeaderRowProps) {
  const {open, selectedKey, tabs} = experimental_usePanelTabs()
  const panel = experimental_useAppPanel()
  const rpc = useRpc<typeof rpcContract>()
  const show = useOpen()
  const environmentId = environment?.id
  const detail = tabs.find(tab => tab.key === selectedKey)?.detail
  const path = open ? filePathOf(detail, environmentId) : null
  const [pending, setPending] = useState<ExternalFile | null>(null)
  const [error, setError] = useState('')
  const latest = useRef({rpc, panel, show})
  latest.current = {rpc, panel, show}
  const redirected = useRef<string | null>(null)
  useEffect(() => {
    setPending(null)
    setError('')
    // После перехода на цель не открываем её ещё раз.
    const previous = redirected.current
    redirected.current = null
    if (!environmentId || !path || path === previous) return
    let cancelled = false
    void latest.current.rpc.call('resolve_path', {path, environmentId, automatic: true}).then(result => {
      if (cancelled || !result || result.kind === 'workspace') return
      // Не переключаем панель, если за время проверки пользователь ушёл с вкладки.
      const current = latest.current.panel.getTabs()
      if (!current.open || current.selectedKey !== selectedKey) return
      if (result.kind === 'confirm') return setPending(result)
      redirected.current = result.path
      try { latest.current.show(result) } catch (cause) { setError(message(cause)) }
    }, () => { /* Для отсутствующих и запрещённых файлов остаётся штатный экран bb. */ })
    return () => { cancelled = true }
  }, [path, environmentId, threadId, selectedKey])
  if (error) return <p role="alert">{error}</p>
  return pending && environmentId ? <ConfirmLink file={pending} environmentId={environmentId}/> : null
}

export default definePluginApp(app => {
  app.slots.experimental_threadHeaderRow({id: 'follow-links', component: FollowLinks})
  app.slots.fileOpener({
    id: previewId, title: 'Symlink Open', extensions: [], component: ({Original}) => <Original/>
  })
  app.slots.experimental_tab({
    ...tab, title: 'Доверенные папки', icon: 'FolderOpen', component: OpenPath,
    useVisible: ({environment}) => Boolean(environment)
  })
})

import {useEffect, useState} from 'react'
import {
  experimental_usePanelTabs, experimental_useAppPanel, definePluginApp, useBbNavigate, useRpc,
  type ExperimentalThreadHeaderRowProps, type ExperimentalThreadTabProps
} from '@get-bb/plugin-sdk/app'
import type {rpcContract} from './server'

// Явный обработчик не даёт сторонним файловым менеджерам повторно выбирать корень.
const previewId = 'native-preview'

type ExternalFile = {path: string, hostId: string}

function ConfirmLink({file}: {file: ExternalFile}) {
  const navigate = useBbNavigate()
  return <button className="rounded border p-2 break-all text-left" onClick={() =>
    navigate.experimental_openFilePreview({
      opener: previewId,
      target: {kind: 'host', hostId: file.hostId, path: file.path}, location: null
    })}>Открыть файл вне папок проекта — {file.path}</button>
}

function OpenPath({environment}: ExperimentalThreadTabProps) {
  const rpc = useRpc<typeof rpcContract>()
  const navigate = useBbNavigate()
  const [path, setPath] = useState('')
  const [pending, setPending] = useState<ExternalFile | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function open() {
    if (!environment || busy) return
    setBusy(true)
    setPending(null)
    setError('')
    try {
      const environmentId = environment.id
      const result = await rpc.call('resolve_path', {path, environmentId})
      if (result.kind === 'confirm') return setPending(result)
      const target = result.kind === 'host'
        ? {kind: 'host' as const, hostId: result.hostId, path: result.path}
        : {kind: 'workspace' as const, environmentId, path: result.path}
      if (!navigate.experimental_openFilePreview({target, location: null, opener: previewId}))
        setError('bb не принял запрос открытия')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setBusy(false) }
  }
  return <div className="flex flex-col gap-3 p-3">
    <form className="flex flex-col gap-3" onSubmit={e => {e.preventDefault(); void open()}}>
      <label htmlFor="file-path">Абсолютный путь или путь от корня проекта</label>
      <input id="file-path" autoFocus className="rounded border p-2" value={path} disabled={busy}
        onChange={e => {setPending(null); setPath(e.target.value)}} placeholder="data/…" />
      <button className="rounded border p-2" disabled={busy || !path.trim() || !environment}>Открыть</button>
      {error && <p role="alert">{error}</p>}
    </form>
    {pending && <ConfirmLink file={pending}/>}
  </div>
}

// Вкладки bb уже содержат путь. Расширение файла здесь не требуется.
function FollowLinks({environment}: ExperimentalThreadHeaderRowProps) {
  const {open, selectedKey, tabs} = experimental_usePanelTabs()
  const panel = experimental_useAppPanel()
  const rpc = useRpc<typeof rpcContract>()
  const navigate = useBbNavigate()
  const environmentId = environment?.id
  const detail = tabs.find(tab => tab.key === selectedKey)?.detail
  const path = open && detail?.kind === 'file' ? detail.path : null
  const [pending, setPending] = useState<(ExternalFile & {key: string}) | null>(null)
  const key = JSON.stringify([environmentId, selectedKey, path])
  useEffect(() => {
    // Путь вкладки host уже абсолютный. Повторно его не открываем.
    if (!environmentId || !path || /^(?:[/\\]|[a-z]:[/\\])/i.test(path)) return
    let cancelled = false
    void rpc.call('resolve_path', {path, environmentId}).then(result => {
      if (cancelled || result.kind === 'workspace') return
      // Не переключаем панель, если за время проверки пользователь ушёл с вкладки.
      const current = panel.getTabs()
      if (!current.open || current.selectedKey !== selectedKey) return
      if (result.kind === 'confirm') return setPending({...result, key})
      navigate.experimental_openFilePreview({
        opener: previewId,
        target: {kind: 'host', hostId: result.hostId, path: result.path},
        location: null
      })
    }, () => { /* Для отсутствующих и запрещённых файлов остаётся штатный экран bb. */ })
    return () => { cancelled = true }
  }, [path, environmentId, selectedKey, key, rpc, navigate, panel])
  return pending?.key === key ? <ConfirmLink file={pending}/> : null
}

export default definePluginApp(app => {
  app.slots.fileOpener({
    id: previewId,
    title: 'Symlink Open',
    extensions: [],
    component: ({Original}) => <Original/>
  })
  app.slots.experimental_threadHeaderRow({id: 'follow-links', component: FollowLinks})
  app.slots.experimental_tab({
    context: {kind: 'thread'}, availability: 'action', id: 'open-path',
    title: 'Открыть по пути', icon: 'FileText', component: OpenPath,
    useVisible: ({environment}) => Boolean(environment)
  })
})

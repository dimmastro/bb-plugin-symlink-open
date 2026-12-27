import {useEffect, useRef, useState} from 'react'
import {
  experimental_usePanelTabs, experimental_useAppPanel, experimental_FilePreview as FilePreview,
  definePluginApp, useBbNavigate, useRpc,
  type ExperimentalThreadHeaderRowProps, type ExperimentalThreadActionTabProps
} from '@get-bb/plugin-sdk/app'
import type {rpcContract} from './server'

const russian = typeof navigator !== 'undefined' && navigator.language.startsWith('ru')
const text = (english: string, ru: string) => russian ? ru : english
const foldersTitle = text('Trusted folders', 'Доверенные папки')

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
    })) throw Error(text('bb could not open the preview', 'bb не принял запрос открытия файла'))
  }
}

function ConfirmLink({file, environmentId}: {
  file: ExternalFile, environmentId: string
}) {
  const open = useOpen()
  const rpc = useRpc<typeof rpcContract>()
  const [error, setError] = useState('')
  async function accept(remember: boolean) {
    try {
      if (remember && file.folder) {
        await rpc.call('folders', {environmentId, add: file.folder})
      }
      open(file)
    } catch (cause) { setError(message(cause)) }
  }
  return <section className="m-3 flex flex-col gap-3 rounded-lg border p-4 text-sm">
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Symlink Open</span>
      <strong>{text('This link points outside the project', 'Ссылка ведёт за пределы проекта')}</strong>
      <bdi className="break-all font-mono">{file.path}</bdi>
    </div>
    <p className="text-muted-foreground">{text(
      'Trust this folder to open files in it and its subfolders automatically for this project on this machine.',
      'Если доверять папке, файлы в ней и её подпапках будут открываться автоматически в этом проекте на этой машине.'
    )}</p>
    <div className="flex flex-wrap gap-2">
      <button className="rounded bg-foreground px-3 py-2 text-background" onClick={() => void accept(false)}>
        {text('Open once', 'Открыть один раз')}
      </button>
      {file.folder && <button className="rounded border px-3 py-2 break-all" onClick={() => void accept(true)}>
        {text('Trust folder and open', 'Доверять папке и открыть')} · <bdi>{file.folder}</bdi>
      </button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}

function PluginTab({environment, params}: ExperimentalThreadActionTabProps) {
  if (params && typeof params === 'object' && !Array.isArray(params) &&
      typeof params.path === 'string' && typeof params.hostId === 'string') {
    return <FilePreview target={{kind: 'host', path: params.path, hostId: params.hostId}}
      renderPreview={({content}) => <pre className="overflow-auto h-full">{content}</pre>}/>
  }
  return environment ? <FolderSettings key={environment.id} environmentId={environment.id}/> : null
}

function FolderSettings({environmentId}: {environmentId: string}) {
  const rpc = useRpc<typeof rpcContract>()
  const [folder, setFolder] = useState('')
  const [dirs, setDirs] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    rpc.call('folders', {environmentId}).then(list => {
      if (active) setDirs(list)
    }, e => { if (active) setError(message(e)) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [environmentId, rpc])
  async function update(change: {add: string} | {remove: string}) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      setDirs(await rpc.call('folders', {environmentId, ...change}))
      if ('add' in change) setFolder('')
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }
  return <section className="flex flex-col gap-4 p-4 text-sm">
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Symlink Open</span>
      <h2 className="text-lg font-semibold">{foldersTitle}</h2>
      <p className="text-muted-foreground">{text(
        'Open files from these folders and their subfolders automatically. This list applies to the current project on this machine.',
        'Файлы из этих папок и их подпапок открываются автоматически. Список действует для текущего проекта на этой машине.'
      )}</p>
    </div>
    {dirs.length > 0 && <ul className="rounded-lg border divide-y">
      {dirs.map(dir => <li key={dir} className="flex items-center gap-3 p-3">
        <bdi className="flex-1 font-mono break-all">{dir}</bdi>
        <button className="rounded border px-3 py-1" disabled={busy}
          onClick={() => void update({remove: dir})}>{text('Forget', 'Забыть')}</button>
      </li>)}
    </ul>}
    <form className="flex flex-col gap-2" onSubmit={e => {e.preventDefault(); void update({add: folder})}}>
      <label className="font-medium" htmlFor="symlink-folder">{text('Folder on the project machine', 'Папка на машине проекта')}</label>
      <div className="flex flex-wrap gap-2">
        <input id="symlink-folder" className="min-w-0 flex-1 rounded border px-3 py-2" value={folder} disabled={busy}
          onChange={e => setFolder(e.target.value)} placeholder={text('Absolute folder path', 'Абсолютный путь к папке')}/>
        <button className="rounded bg-foreground text-background px-3 py-2 disabled:opacity-50"
          disabled={busy || !folder.trim()}>{text('Add folder', 'Добавить папку')}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
    <p className="text-xs text-muted-foreground">{text(
      'Additional bb project folders are already trusted. These settings only affect Symlink Open.',
      'Дополнительные папки проекта bb уже считаются доверенными. Настройки влияют только на Symlink Open.'
    )}</p>
  </section>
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
    ...tab, title: foldersTitle, icon: 'FolderOpen', component: PluginTab,
    useVisible: ({environment}) => Boolean(environment)
  })
})

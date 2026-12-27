// Проверяем собранный модуль с имитацией панели bb после bb plugin build.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import plugin from './dist/server.js'
import host from './dist/host.js'
import {mkdtemp, mkdir, writeFile, symlink, rm, realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('Доверие ограничено проектом и машиной, отзывается без удаления файлов', async t => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'bb-host-')))
  t.after(() => rm(base, {recursive: true, force: true}))
  const root = join(base, 'project'), data = join(base, 'data')
  await mkdir(root)
  await mkdir(data)
  await writeFile(join(data, 'file'), '')
  await symlink(data, join(root, 'link'), 'junction')
  const kv = new Map()
  let rpc
  plugin({
    storage: {kv},
    hosts: {experimental_client: () => ({call: (method, input) => host.handlers[method](input)})},
    sdk: {
      environments: {get: async ({environmentId}) => ({
        path: root, status: 'ready', additionalPaths: [],
        hostId: environmentId === 'remote' ? 'other' : 'machine',
        projectId: environmentId === 'second' ? 'elsewhere' : 'project'
      })},
      projects: {get: async () => ({sources: []})}
    },
    rpc: {register: (_, methods) => { rpc = methods }}
  })
  const file = {environmentId: 'first', path: 'link/file', automatic: true}
  assert.equal((await rpc.resolve_path(file)).kind, 'confirm')
  await rpc.folders({environmentId: 'first', add: data})
  assert.equal((await rpc.resolve_path(file)).kind, 'host')
  for (const environmentId of ['second', 'remote'])
    assert.equal((await rpc.resolve_path({...file, environmentId})).kind, 'confirm')
  await rpc.folders({environmentId: 'first', remove: data})
  assert.equal((await rpc.resolve_path(file)).kind, 'confirm')
})

test('Обычный клик, прямой путь, защита от повторного открытия и резервная вкладка', async () => {
  const state = {open: true, selectedKey: 'tab', tabs: [
    {key: 'tab', detail: {kind: 'file', path: 'data/file'}}
  ]}
  const file = {path: '/external/file', hostId: 'machine'}
  const requests = [], fallback = [], refs = []
  let accepted = true, opener, row, index = 0
  const jsx = (type, props) => ({type, props})
  globalThis.__bbPluginRuntime = {
    react: {
      useEffect: f => f(), useState: value => [value, () => {}],
      useRef: initial => refs[index++] ??= {current: initial}
    },
    jsxRuntime: {jsx, jsxs: jsx},
    pluginSdkApp: {
      definePluginApp: f => f,
      experimental_usePanelTabs: () => state,
      experimental_useAppPanel: () => ({getTabs: () => state, openTab: req => fallback.push(req)}),
      useBbNavigate: () => ({experimental_openFilePreview: req => {requests.push(req); return accepted}}),
      useRpc: () => ({call: async (_, input) => input.path === 'regular' ? null : {...file, kind: 'host'}})
    }
  }
  const {default: register} = await import('./dist/app.js')
  register({slots: {
    fileOpener: slot => { opener = slot },
    experimental_threadHeaderRow: slot => { row = slot.component },
    experimental_tab: () => {}
  }})
  async function select(path, source, pluginId = 'file-manager') {
    index = 0
    state.tabs[0].detail = source ? {
      kind: 'plugin', pluginId,
      tab: {id: 'file-opener:preview', context: {kind: 'thread'}, availability: 'action'},
      params: {path, source}
    } : {kind: 'file', path}
    row({environment: {id: 'env'}})
    await Promise.resolve()
  }
  await select('data/file')
  await select(file.path)
  assert.equal(requests.length, 1)
  await select('regular')
  await select(file.path)
  assert.equal(requests.length, 1)
  assert.deepEqual(fallback[0].params, file)
  accepted = false
  await select('data/file')
  assert.equal(requests.length, 2)
  assert.deepEqual(fallback[1].params, file)
  // Формат вкладок, полученный в bb 0.52 при клике по ссылке в чате.
  const source = {kind: 'workspace', environmentId: 'env', projectId: null, threadId: 'thread'}
  accepted = true
  await select('data/file', source)
  assert.equal(requests.length, 3)
  await select(file.path, {...source, kind: 'host'})
  assert.equal(fallback.length, 2)
  await select('regular')
  await select(file.path, {...source, kind: 'host'})
  assert.equal(fallback.length, 3)
  await select('data/file', {...source, kind: 'thread-storage'})
  await select('data/file', {...source, environmentId: 'other'})
  await select('data/file', source, 'symlink-open')
  assert.equal(requests.length, 3)
  assert.equal(fallback.length, 3)
  for (const req of requests) {
    assert.equal(req.opener, opener.id)
    assert.deepEqual(req.target, {kind: 'host', ...file})
  }
  assert.deepEqual(opener.extensions, [])
  const Original = () => null
  assert.equal(opener.component({Original}).type, Original)
})

test('Папка bb разрешается автоматически, замещённая папка исключается', async () => {
  let rpc
  const env = {path: '/project', status: 'ready', projectId: 'p', hostId: 'one',
    additionalPaths: [{path: '/alternate', replaces: '/old'}]}
  plugin({
    storage: {kv: new Map()},
    sdk: {
      environments: {get: async () => env},
      projects: {
        get: async () => ({sources: [{id: 'elsewhere', hostId: 'two'}, {id: 'local', hostId: 'one'}]}),
        sources: {experimental_folders: {list: async args => {
          assert.deepEqual(args, {projectId: 'p', sourceId: 'local'})
          return [{path: '/old'}, {path: '/shared'}]
        }}}
      }
    },
    hosts: {experimental_client: () => ({call: async (method, input, target) => {
      assert.equal(method, 'resolve_file')
      assert.deepEqual(target, {hostId: 'one'})
      assert.deepEqual(input.external, ['/alternate', '/shared'])
      return {kind: 'host', path: '/shared/report'}
    }})},
    rpc: {register: (_, methods) => { rpc = methods }}
  })
  assert.deepEqual(await rpc.resolve_path({environmentId: 'env', path: 'report', automatic: true}),
    {kind: 'host', path: '/shared/report', hostId: 'one'})
})

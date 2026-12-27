// Проверяем собранный модуль с имитацией панели bb после bb plugin build.
import assert from 'node:assert/strict'
import {test} from 'node:test'

test('При автоматическом и подтверждённом открытии выбирается встроенный просмотрщик', async () => {
  const state = {open: true, selectedKey: 'tab', tabs: [
    {key: 'tab', detail: {kind: 'file', path: 'data/file'}}
  ]}
  const file = {path: '/external/file', hostId: 'machine'}
  const requests = []
  let kind = 'host', pending = null, opener, row
  const jsx = (type, props) => ({type, props})
  globalThis.__bbPluginRuntime = {
    react: {useEffect: f => f(), useState: () => [pending, value => { pending = value }]},
    jsxRuntime: {jsx, jsxs: jsx},
    pluginSdkApp: {
      definePluginApp: f => f,
      experimental_usePanelTabs: () => state,
      experimental_useAppPanel: () => ({getTabs: () => state}),
      useBbNavigate: () => ({experimental_openFilePreview: req => requests.push(req)}),
      useRpc: () => ({call: async () => ({...file, kind})})
    }
  }
  const {default: register} = await import('./dist/app.js')
  register({slots: {
    fileOpener: slot => { opener = slot },
    experimental_threadHeaderRow: slot => { row = slot.component },
    experimental_tab: () => {}
  }})
  const props = {environment: {id: 'env'}}
  row(props)
  await Promise.resolve()
  assert.equal(requests.length, 1)
  kind = 'confirm'
  row(props)
  await Promise.resolve()
  assert.equal(requests.length, 1)
  const button = row(props)
  button.type(button.props).props.onClick()
  assert.equal(requests.length, 2)
  for (const req of requests) {
    assert.equal(req.opener, opener.id)
    assert.deepEqual(req.target, {kind: 'host', ...file})
  }
  assert.deepEqual(opener.extensions, [])
  const Original = () => null
  assert.equal(opener.component({Original}).type, Original)
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, writeFile, symlink, rm, realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {canonicalFolder, resolveFile} from './resolve.mjs'

test('Пути и разрешённые папки определяются отдельно для каждого проекта', async t => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'bb-links-')))
  t.after(() => rm(base, {recursive: true, force: true}))
  const data = join(base, 'data')
  const outside = join(base, 'data-other')
  for (const dir of [data, outside]) {
    await mkdir(dir)
    await writeFile(join(dir, 'без расширения'), '')
  }
  await symlink(outside, join(data, 'other'), 'junction')
  for (const name of ['first', 'second']) {
    const root = join(base, name)
    const external = name === 'first' ? [data] : []
    const config = {root, external}
    await mkdir(root)
    await writeFile(join(root, 'file.txt'), '')
    await symlink(data, join(root, 'alias'), 'junction')
    assert.deepEqual(await resolveFile(join(root, 'file.txt'), config),
      {kind: 'workspace', path: 'file.txt'})
    assert.deepEqual(await resolveFile('alias/без расширения', config),
      {kind: name === 'first' ? 'host' : 'confirm', path: join(data, 'без расширения'),
        ...(name === 'first' ? {} : {folder: data})})
    assert.equal((await resolveFile('alias/other/без расширения', config)).kind, 'confirm')
    await assert.rejects(resolveFile(join(outside, 'без расширения'), config))
    await assert.rejects(resolveFile('../data/без расширения', config))
    await assert.rejects(resolveFile('alias', config))
    await assert.rejects(resolveFile('missing', config))
    const trusted = [await canonicalFolder(join(root, 'alias'))]
    const options = {root, trusted, automatic: true}
    const target = join(data, 'без расширения')
    for (const path of [target, join(root, 'alias', 'без расширения'), 'alias/без расширения']) {
      assert.deepEqual(await resolveFile(path, options), {kind: 'host', path: target})
    }
    assert.equal(await resolveFile(join(outside, 'без расширения'), options), null)
    assert.equal((await resolveFile('alias/other/без расширения', options)).kind, 'confirm')
    await assert.rejects(canonicalFolder(target))
    await assert.rejects(canonicalFolder('relative'))
  }
})

test('Цепочка ссылок на файл, выход из доверенной папки и замена цели', async t => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'bb-chain-')))
  t.after(() => rm(base, {recursive: true, force: true}))
  const root = join(base, 'project')
  const shared = join(base, 'shared')
  const other = join(base, 'other')
  await mkdir(root)
  for (const folder of [shared, other]) {
    await mkdir(folder)
    await writeFile(join(folder, 'report.csv'), 'name,value')
  }
  await symlink(shared, join(root, 'reports'), 'junction')
  await symlink(join(root, 'reports', 'report.csv'), join(root, 'latest'), 'file')
  const options = {root, trusted: [await canonicalFolder(shared)]}
  assert.deepEqual(await resolveFile('latest', options), {kind: 'host', path: join(shared, 'report.csv')})
  await rm(join(shared, 'report.csv'))
  await symlink(join(other, 'report.csv'), join(shared, 'report.csv'), 'file')
  assert.deepEqual(await resolveFile('latest', options), {
    kind: 'confirm', path: join(other, 'report.csv'), folder: other
  })
  await symlink(join(root, 'loop'), join(root, 'loop'), 'file')
  await assert.rejects(resolveFile('loop', options))
})

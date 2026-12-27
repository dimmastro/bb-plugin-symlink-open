import { realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

function inside(root, path) {
  const part = relative(root, path)
  return !isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep)
}

export async function canonicalFolder(path) {
  if (!isAbsolute(path)) throw Error('Укажите абсолютный путь к папке')
  const dir = await realpath(path)
  if (dirname(dir) === dir || !(await stat(dir)).isDirectory())
    throw Error('Выберите папку ниже корня диска')
  return dir
}

/** @param {string} input @param {{root: string, external?: string[], trusted?: string[], automatic?: boolean}} options */
export async function resolveFile(input, {root, external = [], trusted = [], automatic = false}) {
  if (!isAbsolute(root) || !input.trim() || input.includes('\0') ||
      input.split(sep === '/' ? '/' : /[/\\]/).includes('..'))
    throw Error('Некорректный путь')
  const path = resolve(root, input)
  const roots = [root, ...external.filter(isAbsolute)]
  if (![...roots, ...trusted].some(dir => inside(dir, path))) {
    if (automatic) return null
    throw Error('Путь вне проекта')
  }
  // Проверяем цель всей цепочки ссылок до передачи пути просмотрщику.
  const target = await realpath(path)
  if (!(await stat(target)).isFile()) throw Error('Укажите обычный файл')
  const project = await realpath(root)
  if (inside(project, target))
    return {kind: 'workspace', path: relative(project, target).split(sep).join('/')}
  for (const dir of roots.slice(1)) {
    const trusted = await realpath(dir).catch(() => null)
    if (trusted && inside(trusted, target)) return {kind: 'host', path: target}
  }
  // Сохранённые пути уже канонические. Подмена папки ссылкой не расширяет доверие.
  if (trusted.some(dir => inside(dir, target))) return {kind: 'host', path: target}
  return {kind: 'confirm', path: target, folder: dirname(target)}
}

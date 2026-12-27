import {experimental_defineHostEntry} from '@get-bb/plugin-sdk'
import {hostContract, resultSchema} from './contract'
import {canonicalFolder, resolveFile} from './resolve.mjs'

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    canonical_folder: ({path}) => canonicalFolder(path),
    resolve_file: async ({path, ...options}) =>
      resultSchema.nullable().parse(await resolveFile(path, options))
  }
})

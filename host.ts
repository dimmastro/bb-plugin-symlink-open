import {experimental_defineHostEntry} from '@get-bb/plugin-sdk'
import {hostContract, resultSchema} from './contract'
import {resolveFile} from './resolve.mjs'

export default experimental_defineHostEntry({
  contract: hostContract,
  handlers: {
    resolve_file: async ({path, root, external}) =>
      resultSchema.parse(await resolveFile(path, {root, external}))
  }
})

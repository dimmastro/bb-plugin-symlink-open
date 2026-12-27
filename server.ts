import {defineRpcContract, type BbPluginApi} from '@get-bb/plugin-sdk'
import {z} from 'zod'
import {filePath, hostContract, resultSchema} from './contract'

export const rpcContract = defineRpcContract({
  resolve_path: {
    input: z.object({path: filePath, environmentId: z.string().min(1)}).strict(),
    output: resultSchema.extend({hostId: z.string()})
  }
})

export default function plugin(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({contract: hostContract})
  bb.rpc.register(rpcContract, {
    resolve_path: async ({path, environmentId}) => {
      const env = await bb.sdk.environments.get({environmentId})
      const {hostId, projectId, path: root} = env
      if (!root || env.status !== 'ready') throw Error('Рабочая папка bb ещё не готова')
      const external = env.additionalPaths.map(item => item.path)
      const project = await bb.sdk.projects.get({projectId})
      const source = project.sources.find(item => item.hostId === hostId)
      if (source) {
        const folders = await bb.sdk.projects.sources.experimental_folders.list({
          projectId, sourceId: source.id
        })
        for (const folder of folders) {
          if (!env.additionalPaths.some(item => item.replaces === folder.path))
            external.push(folder.path)
        }
      }
      const result = await host.call('resolve_file', {path, root, external}, {hostId})
      return {...result, hostId}
    }
  })
}

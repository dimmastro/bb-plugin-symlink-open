import {defineRpcContract, type BbPluginApi} from '@get-bb/plugin-sdk'
import {z} from 'zod'
import {filePath, hostContract, resultSchema} from './contract'

const environment = z.object({environmentId: z.string().min(1)})
export const rpcContract = defineRpcContract({
  resolve_path: {
    input: environment.extend({path: filePath, automatic: z.boolean().optional()}).strict(),
    output: resultSchema.extend({hostId: z.string()}).nullable()
  },
  folders: {
    input: environment.extend({add: filePath.optional(), remove: filePath.optional()}).strict(),
    output: z.array(filePath)
  }
})

export default function plugin(bb: BbPluginApi) {
  const host = bb.hosts.experimental_client({contract: hostContract})
  async function context(environmentId: string) {
    const env = await bb.sdk.environments.get({environmentId})
    if (!env.path || env.status !== 'ready') throw Error('Рабочая папка bb ещё не готова')
    const key = 'trusted:' + JSON.stringify([env.projectId, env.hostId])
    const folders = await bb.storage.kv.get<string[]>(key) ?? []
    return {env, root: env.path, key, folders}
  }
  bb.rpc.register(rpcContract, {
    folders: async ({environmentId, add, remove}) => {
      const {env, key, folders} = await context(environmentId)
      if (!add && !remove) return folders
      const updated = new Set(folders)
      if (add) {
        const dir = await host.call('canonical_folder', {path: add}, {hostId: env.hostId})
        updated.add(dir)
      }
      if (remove) updated.delete(remove)
      await bb.storage.kv.set(key, [...updated])
      return [...updated]
    },
    resolve_path: async ({path, environmentId, automatic}) => {
      const {env, root, folders: trusted} = await context(environmentId)
      const {hostId, projectId} = env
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
      const result = await host.call('resolve_file', {
        path, root, external, trusted, automatic: !!automatic
      }, {hostId})
      return result && {...result, hostId}
    }
  })
}

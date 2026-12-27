import {defineRpcContract} from '@get-bb/plugin-sdk'
import {z} from 'zod'

export const filePath = z.string().min(1).max(4096)
export const resultSchema = z.object({
  kind: z.enum(['workspace', 'host', 'confirm']),
  path: z.string()
})

export const hostContract = defineRpcContract({
  resolve_file: {
    input: z.object({path: filePath, root: filePath, external: z.array(filePath)}),
    output: resultSchema
  }
})

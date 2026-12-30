import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { parseUpdate } from './channel-update.js'
import { UPDATE_KIND } from './shared.js'

export function registerChannelUpdateTool(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'propose_channel_update',
    description: 'Only for a settings request with a request UUID. Show a review card for the requested fields. No writes or generation. Never ask for credentials, access local files or supply URLs. For explicit preferences, use the plugin choices provided. Do not claim provider compatibility without public documentation. Omit uncertain values.',
    parameters: {
      request: { type: 'string', required: true, description: 'Exact request UUID supplied by the settings page.' },
      changes: { type: 'object', required: true, additionalProperties: true,
        description: 'Changed fields only. Use the exact field names in allowed, values from choices, model/editModel identifiers or an integer seed (0–2147483647).' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        request: { type: 'string', required: true },
        changes: { type: 'object', required: true, additionalProperties: true },
      } },
      render: (_args, value) => [{ type: 'text' as const, text: JSON.stringify(value) }],
      presentationMeta: (_args, value) => ({ kind: UPDATE_KIND, ...value }),
    },
    async execute(args) { return parseUpdate(args) },
  }))
}

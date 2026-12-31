/** Shared BYOK credential resolution for the Agent tools and the Studio route. */
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import { CLOUD_CREDENTIAL_REFS, PROVIDER_DISPLAY_NAMES, PROVIDER_ENGLISH_NAMES, QWEN_TOKEN_PLAN_API_KEY_ENV, type CloudImageProvider } from './shared.js'

/**
 * Resolve one provider's stored API key to a non-blank value. Blank values
 * never count as configured: the host treats an empty stored value as absent,
 * and a whitespace-only key is never sent to a provider.
 */
export async function resolveApiKey(ctx: Context, provider: CloudImageProvider, keyRef?: string, env?: Readonly<Record<string, string | undefined>>): Promise<string | undefined> {
  const reference = credentialRef(keyRef ?? CLOUD_CREDENTIAL_REFS[provider])
  const credential = await ctx.credentials.resolve(reference)
  const value = credential?.value.trim() ?? ''
  if (value.length > 0) return value
  if (provider === 'qwen-token-plan' && keyRef === undefined) {
    // Match the voice provider: a DSH credential reference may be backed by the
    // live process environment. Qwen Token Plan keys can be supplied either way.
    const explicitRef = credentialRef(QWEN_TOKEN_PLAN_API_KEY_ENV)
    // A user-scoped credential can live under either the raw provider key or
    // this host's namespaced reference; do not miss the latter when env is set.
    const explicit = explicitRef === reference ? undefined : await ctx.credentials.resolve(explicitRef)
    const ambient = env === undefined
      ? explicit?.value ?? process.env[QWEN_TOKEN_PLAN_API_KEY_ENV]
      : env[QWEN_TOKEN_PLAN_API_KEY_ENV] ?? explicit?.value
    const trimmed = typeof ambient === 'string' ? ambient.trim() : ''
    return trimmed.length > 0 ? trimmed : undefined
  }
  return undefined
}

/**
 * Resolve one provider's API key or fail with a user-facing message that says
 * where to configure it. Passing `tool` selects the Agent-facing English
 * wording; without it the message is the browser-facing Chinese one used by
 * the Studio route.
 */
export async function requireApiKey(ctx: Context, provider: CloudImageProvider, tool?: string, keyRef?: string): Promise<string> {
  const value = await resolveApiKey(ctx, provider, keyRef)
  if (value !== undefined) return value
  if (provider === 'qwen-token-plan') {
    throw new Error(tool === undefined
      ? `${PROVIDER_DISPLAY_NAMES[provider]} 尚未配置 API Key，请先设置 ${QWEN_TOKEN_PLAN_API_KEY_ENV}，并在「图像生成」设置中选择 Qwen Token Plan`
      : `${tool} requires ${QWEN_TOKEN_PLAN_API_KEY_ENV} in the DSH credentials or environment; add the existing Qwen Token Plan key, then select the Qwen Token Plan image provider.`)
  }
  throw new Error(tool === undefined
    ? `${PROVIDER_DISPLAY_NAMES[provider]} 尚未配置 API Key，请先在「图像生成」插件设置中配置`
    : `${tool} requires the ${PROVIDER_ENGLISH_NAMES[provider]} API key; configure it in the Image Generation plugin settings.`)
}

// Deep imports skip `undici`'s index.js on purpose: importing the package
// entry runs its `global.js`, which installs a fresh default Agent under BOTH
// global dispatcher symbols when `undici.globalDispatcher.2` is unset —
// silently replacing a host that only seeded the legacy symbol (#180 review).
// Types come from the public entry; these adapters never touch global state.
import connectTunnel from 'undici/lib/api/api-connect.js'
import Agent from 'undici/lib/dispatcher/agent.js'
import Dispatcher1Wrapper from 'undici/lib/dispatcher/dispatcher1-wrapper.js'
import Pool from 'undici/lib/dispatcher/pool.js'
import ProxyAgent from 'undici/lib/dispatcher/proxy-agent.js'
import Socks5ProxyAgent from 'undici/lib/dispatcher/socks5-proxy-agent.js'
import type { Dispatcher } from 'undici'
import { parseProxyEndpoint, type ProviderProxySettings } from './proxy-settings.js'
import type { ImageProvider } from './shared.js'

export interface ProviderTransport {
  fetch: typeof fetch
  proxied: boolean
}

export interface WithProviderTransport {
  transport?: ProviderTransport | undefined
}

// Node/Electron's built-in fetch may still use Undici's legacy handler API.
const direct = new Dispatcher1Wrapper(new Agent())
const proxyAgents = new Map<string, Dispatcher>()
const MAX_PROXY_AGENTS = 32

// The Undici entry normally adds connect() to Dispatcher.prototype. Give only
// the HTTP proxy's upstream pool that method so HTTPS CONNECT works on cold load.
class ProxyTunnelPool extends Pool {
  override connect = connectTunnel
}

function proxyAgent(url: URL): Dispatcher {
  const key = url.href
  const cached = proxyAgents.get(key)
  if (cached !== undefined) {
    proxyAgents.delete(key)
    proxyAgents.set(key, cached)
    return cached
  }
  const agent = new Dispatcher1Wrapper(url.protocol === 'socks5:'
    ? new Socks5ProxyAgent(key)
    : new ProxyAgent({ uri: key, clientFactory: (origin, options) => new ProxyTunnelPool(origin, options) }))
  proxyAgents.set(key, agent)
  if (proxyAgents.size > MAX_PROXY_AGENTS) {
    const oldest = proxyAgents.keys().next().value!
    const retired = proxyAgents.get(oldest)!
    proxyAgents.delete(oldest)
    void retired.close().catch(() => undefined)
  }
  return agent
}

export function providerTransport(settings: ProviderProxySettings | undefined, provider: ImageProvider): ProviderTransport | undefined {
  const rule = settings?.[provider]
  if (rule === undefined || rule.mode === 'inherit') return undefined
  if (rule.mode !== 'direct' && rule.mode !== 'proxy') throw new Error('Invalid image provider proxy mode')
  const url = rule.mode === 'proxy' ? parseProxyEndpoint(rule.url ?? '') : undefined
  return {
    proxied: url !== undefined,
    fetch: (resource, init) => {
      // Node's fetch accepts the Undici extension but DOM RequestInit omits it.
      const options: RequestInit & { dispatcher: Dispatcher } = { ...init, dispatcher: url === undefined ? direct : proxyAgent(url) }
      return globalThis.fetch(resource, options)
    },
  }
}

/** Strict downloads pin a validated destination using node:https, which cannot use these dispatchers. */
export function assertStrictDownloadTransport(transport: ProviderTransport | undefined): void {
  if (transport?.proxied) throw new Error('Strict image downloads cannot use a provider proxy. Select Direct (or Inherit) for this provider, or use an inline image response if supported.')
}

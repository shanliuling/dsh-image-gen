import type { ImageProvider } from './shared.js'

export type ProviderProxyMode = 'inherit' | 'direct' | 'proxy'
export type ProviderProxySettings = Partial<Record<ImageProvider, { mode: ProviderProxyMode; url?: string }>>

/** Accept an endpoint only, never credentials, a URL path, or options. */
export function parseProxyEndpoint(value: string): URL {
  const text = value.trim()
  const invalid = () => new Error('Proxy URL must be an HTTP, HTTPS, or SOCKS5 endpoint without credentials, path, query, or fragment')
  if (!/^(?:https?|socks5):\/\/[^/@?#\\\s]+\/?$/i.test(text)) throw invalid()
  let url: URL
  try { url = new URL(text) } catch { throw invalid() }
  if (!url.hostname || (url.pathname !== '' && url.pathname !== '/') || url.port === '0') throw invalid()
  if (url.protocol === 'socks5:' && !url.port) url.port = '1080'
  return url
}

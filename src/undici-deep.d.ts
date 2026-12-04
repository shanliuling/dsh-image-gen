/**
 * Type declarations for the deep Undici imports in `provider-transport.ts`.
 * Loading the dispatcher classes through their own modules skips `undici`'s
 * `index.js`, whose import-time initialization would install a fresh global
 * Agent over the host's configured dispatchers when the v2 symbol is unset.
 * Types still come from the package's public entry.
 */
declare module 'undici/lib/api/api-connect.js' {
  const connect: import('undici').Dispatcher['connect']
  export default connect
}
declare module 'undici/lib/dispatcher/pool.js' {
  const Pool: typeof import('undici').Pool
  export default Pool
}
declare module 'undici/lib/dispatcher/agent.js' {
  const Agent: typeof import('undici').Agent
  export default Agent
}
declare module 'undici/lib/dispatcher/proxy-agent.js' {
  const ProxyAgent: typeof import('undici').ProxyAgent
  export default ProxyAgent
}
declare module 'undici/lib/dispatcher/socks5-proxy-agent.js' {
  const Socks5ProxyAgent: typeof import('undici').Socks5ProxyAgent
  export default Socks5ProxyAgent
}
declare module 'undici/lib/dispatcher/dispatcher1-wrapper.js' {
  const Dispatcher1Wrapper: typeof import('undici').Dispatcher1Wrapper
  export default Dispatcher1Wrapper
}

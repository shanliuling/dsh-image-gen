import { once } from 'node:events'
import type { Server } from 'node:http'

// fetch refuses these ports. A host whose dynamic range starts at 1024 can hand one out.
const REFUSED = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080])

/** Listen on a loopback port that fetch accepts and return its origin. */
export async function listen(server: Server): Promise<string> {
  for (;;) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing test port')
    if (!REFUSED.has(address.port)) return 'http://127.0.0.1:' + address.port
    server.close()
    await once(server, 'close')
  }
}

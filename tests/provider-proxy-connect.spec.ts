import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { it } from 'vitest'

const run = promisify(execFile)

it('uses HTTPS CONNECT in a fresh process without changing the host dispatcher', async () => {
  const fixture = fileURLToPath(new URL('./fixtures/provider-proxy-connect.mjs', import.meta.url))
  const cert = fileURLToPath(new URL('./fixtures/proxy-loopback-cert.pem', import.meta.url))
  await run(process.execPath, [fixture], {
    env: { ...process.env, NODE_EXTRA_CA_CERTS: cert },
    timeout: 8_000,
  })
}, 10_000)

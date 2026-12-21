import { credentialRef, isCredentialRefName } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { sameOrigin } from './studio-route.js'

function json(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += part.byteLength
    if (bytes > 16 * 1024) throw new Error('request too large')
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function allowedSource(value: string): boolean {
  return ['GEMINI_API_KEY', 'ARK_API_KEY', 'DASHSCOPE_API_KEY', 'KLING_API_KEY', 'DSH_IMAGE_GEN_OPENAI_COMPAT_KEY'].includes(value)
    || /^DSH_IMAGE_GEN_OPENAI_COMPAT_KEY_[A-Z0-9_]+$/.test(value)
}

function allowedTarget(value: string): boolean {
  return /^DSH_VIDEO_GEN_(?:(?:GOOGLE|SEEDREAM|DASHSCOPE|KLING)_KEY(?:_[A-Z0-9_]+)?|OPENAI_COMPAT_KEY(?:_[A-Z0-9_]+)?)$/.test(value)
}

export function videoCredentialCopyHandler(ctx: Context) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!sameOrigin(req) || req.method !== 'POST' || req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
      json(res, 400, { ok: false, error: 'expected-json' }); return
    }
    try {
      const value = JSON.parse(await readBody(req)) as { from?: unknown; to?: unknown }
      if (typeof value.from !== 'string' || typeof value.to !== 'string' || !isCredentialRefName(value.from) || !isCredentialRefName(value.to)
        || !allowedSource(value.from) || !allowedTarget(value.to)) {
        json(res, 400, { ok: false, error: 'invalid-credential-reference' }); return
      }
      const credential = await ctx.credentials.resolve(credentialRef(value.from))
      if (credential === undefined || credential.value.trim().length === 0) {
        json(res, 404, { ok: false, error: 'source-credential-missing' }); return
      }
      await ctx.credentials.set(credentialRef(value.to), credential.value)
      json(res, 200, { ok: true })
    } catch (cause) {
      json(res, 400, { ok: false, error: cause instanceof Error ? cause.message : 'credential-copy-failed' })
    }
  }
}

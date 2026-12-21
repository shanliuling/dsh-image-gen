import { INSPIRATION_ROUTE } from '../shared.js'
import type { PublicCharacterReferenceCatalog, PublicCharacterReferenceItem } from '../character-reference-contract.js'

let catalogRequest: Promise<PublicCharacterReferenceCatalog> | undefined

/** Load the character catalog from the local DSH route instead of bundling it in the browser. */
export function fetchCharacterReferenceCatalog(): Promise<PublicCharacterReferenceCatalog> {
  catalogRequest ??= requestCharacterReferenceCatalog().catch(error => {
    catalogRequest = undefined
    throw error
  })
  return catalogRequest
}

async function requestCharacterReferenceCatalog(): Promise<PublicCharacterReferenceCatalog> {
  const response = await fetch(`${INSPIRATION_ROUTE}/character/catalog`, {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  const payload = await response.json().catch(() => null) as unknown
  if (!response.ok || !isPublicCharacterReferenceCatalog(payload)) {
    const error = isRecord(payload) && typeof payload.error === 'string' ? payload.error : '角色参考库目录加载失败'
    throw new Error(error)
  }
  return payload
}

function isPublicCharacterReferenceCatalog(value: unknown): value is PublicCharacterReferenceCatalog {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.sourceId !== 'character-reference' || typeof value.version !== 'string' || typeof value.repository !== 'string') return false
  const counts = value.counts
  return isRecord(counts)
    && Number.isInteger(counts.portrait)
    && Number.isInteger(counts.costume)
    && Number.isInteger(counts.pose)
    && Array.isArray(value.items)
    && value.items.every(isPublicCharacterReferenceItem)
}

function isPublicCharacterReferenceItem(value: unknown): value is PublicCharacterReferenceItem {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && (value.kind === 'portrait' || value.kind === 'costume' || value.kind === 'pose')
    && typeof value.title === 'string'
    && typeof value.subtitle === 'string'
    && typeof value.category === 'string'
    && Array.isArray(value.tags)
    && value.tags.every(tag => typeof tag === 'string')
    && typeof value.searchText === 'string'
    && typeof value.prompt === 'string'
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

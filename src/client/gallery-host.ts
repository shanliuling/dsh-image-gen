/** Optional per-window storage for hosts with ephemeral origins. DSH uses
 * its existing browser profile and keys when no host is installed. */
interface GalleryHost {
  project: string
  favoritesChanged(): void
  videoFavorite(id: string): boolean
  setVideoFavorites(ids: readonly string[], favorite: boolean): void
  subscribeVideoHistory?(refresh: () => void): () => void
  syncError(error: unknown): void
}

export let galleryHost: GalleryHost | undefined

export function setGalleryHost(host: GalleryHost): void {
  galleryHost = host
}

export function galleryStorageKey(key: string): string {
  return galleryHost ? key + '-' + galleryHost.project : key
}

export function saveFavoriteList(key: string, favorites: Set<string>): void {
  localStorage.setItem(galleryStorageKey(key), JSON.stringify(Array.from(favorites)))
  galleryHost?.favoritesChanged()
}

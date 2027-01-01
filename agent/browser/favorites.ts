import { getFavoriteFolders, getFavoritePrompts, subscribeFavorites, type FavoriteFolder, type FavoritePrompt } from '../../src/client/gallery-store.js'
import { storage, notifyError } from './api.js'
import { galleryStorageKey, setGalleryHost } from '../../src/client/gallery-host.js'

type Favorites = { inspiration: string[]; characters: string[]; prompts: FavoritePrompt[]; folders: FavoriteFolder[]; videos: string[] }
const store = storage<Favorites | string[]>('favorites')
const videoListeners = new Set<() => void>()
export function refreshVideoHistory() { videoListeners.forEach(refresh => refresh()) }

// Ports are ephemeral. Use the project ID even if a browser reuses a past origin.
export async function hydrateFavorites(id: string) {
  const saved = await store.load()
  const data = Array.isArray(saved) ? { inspiration: saved } : saved
  const initial: Favorites = { characters: [], prompts: [], folders: [], inspiration: [], videos: [], ...data }
  const videos = new Set(initial.videos)
  setGalleryHost({
    project: id,
    favoritesChanged: sync,
    subscribeVideoHistory(refresh) {
      videoListeners.add(refresh)
      return () => { videoListeners.delete(refresh) }
    },
    videoFavorite: key => videos.has(key),
    setVideoFavorites(keys, favorite) {
      if (!keys.some(key => videos.has(key) !== favorite)) return
      for (const key of keys) favorite ? videos.add(key) : videos.delete(key)
      initial.videos = [...videos]
      sync()
    },
    syncError: () => notifyError(new Error('素材库更改未能同步到本机。请检查连接后重试。')),
  })
  const inspiration = galleryStorageKey('dsh-ig-inspiration-favorites')
  const characters = galleryStorageKey('dsh-ig-character-favorites')
  localStorage.setItem(inspiration, JSON.stringify(initial.inspiration))
  localStorage.setItem(characters, JSON.stringify(initial.characters))
  await getFavoriteFolders() // let the shared gallery create its own schema
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(galleryStorageKey('dsh_image_gen_db'))
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction(['favorite_prompts', 'favorite_folders'], 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        for (const [name, entries] of [['favorite_prompts', initial.prompts], ['favorite_folders', initial.folders]] as const) {
          const table = tx.objectStore(name)
          table.clear()
          for (const entry of entries) table.put(entry)
        }
      } catch (e) { reject(e) }
      finally { db.close() }
    }
  })
  function sync() {
    void store.save({ ...initial, inspiration: JSON.parse(localStorage.getItem(inspiration) ?? '[]'),
      characters: JSON.parse(localStorage.getItem(characters) ?? '[]') })
  }
  subscribeFavorites(() => {
    void Promise.all([getFavoritePrompts(), getFavoriteFolders()]).then(([prompts, folders]) => {
      Object.assign(initial, { prompts, folders })
      sync()
    }).catch(notifyError)
  })
}

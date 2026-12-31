import { getFavoriteFolders, getFavoritePrompts, subscribeFavorites, type FavoriteFolder, type FavoritePrompt } from '../../src/client/gallery-store.js'
import { storage, notifyError } from './api.js'

type Favorites = { inspiration: string[]; characters: string[]; prompts: FavoritePrompt[]; folders: FavoriteFolder[] }
const store = storage<Favorites | string[]>('favorites')
const inspiration = 'dsh-ig-inspiration-favorites'
const characters = 'dsh-ig-character-favorites'

// Ports are ephemeral. Use the project ID even if a browser reuses a past origin.
export async function hydrateFavorites(id: string) {
  const open = indexedDB.open.bind(indexedDB)
  indexedDB.open = (name, version) => open(name === 'dsh_image_gen_db' ? name + '-' + id : name, version)
  const saved = await store.load()
  const data = Array.isArray(saved) ? { inspiration: saved } : saved
  const initial: Favorites = { characters: [], prompts: [], folders: [], inspiration: [], ...data }
  localStorage.setItem(inspiration, JSON.stringify(initial.inspiration))
  localStorage.setItem(characters, JSON.stringify(initial.characters))
  await getFavoriteFolders() // let the shared gallery create its own schema
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('dsh_image_gen_db')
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
  const readLists = () => [localStorage.getItem(inspiration) ?? '[]', localStorage.getItem(characters) ?? '[]'] as const
  let last = readLists()
  function sync() {
    last = readLists()
    void store.save({ ...initial, inspiration: JSON.parse(last[0]), characters: JSON.parse(last[1]) })
  }
  function syncLists() {
    if (readLists().some((value, i) => value !== last[i])) sync()
  }
  subscribeFavorites(() => {
    void Promise.all([getFavoritePrompts(), getFavoriteFolders()]).then(([prompts, folders]) => {
      Object.assign(initial, { prompts, folders })
      sync()
    }).catch(notifyError)
  })
  setInterval(syncLists, 1000)
  addEventListener('pagehide', syncLists)
}

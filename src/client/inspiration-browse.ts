const defaults = {
  activeSourceId: '', search: '', category: '', style: '', scene: '', filters: false,
  onlyFavorites: false, visibleLimit: 60, scrollTop: 0,
}

function key(workspace: string, sidebar: boolean) {
  return 'dsh-ig-inspiration:v1:' + JSON.stringify([workspace, sidebar])
}

export function readBrowse(workspace: string, sidebar: boolean) {
  const initial = { ...defaults }
  if (!workspace) return initial
  try {
    const stored = JSON.parse(sessionStorage.getItem(key(workspace, sidebar)) ?? '{}')
    for (const name of Object.keys(initial) as (keyof typeof defaults)[]) {
      const value = stored[name]
      if (typeof value !== typeof initial[name]) continue
      if (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) continue
      Object.assign(initial, { [name]: value })
    }
    initial.visibleLimit = Math.max(defaults.visibleLimit, Math.floor(initial.visibleLimit))
  } catch { /* A blocked or expired session starts with fresh filters. */ }
  return initial
}

export function saveBrowse(workspace: string, sidebar: boolean, state: typeof defaults) {
  if (!workspace) return
  try { sessionStorage.setItem(key(workspace, sidebar), JSON.stringify(state)) } catch { /* optional */ }
}

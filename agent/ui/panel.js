// Runs on the local origin inside the App. The private proof stays here.
async function start() {
  if (window === parent) throw new Error()
  async function post(name, payload) {
    const response = await fetch('/api/panel/' + name, { method: 'POST', body: JSON.stringify(payload),
      headers: { 'Content-Type': 'application/json' }, credentials: 'omit', redirect: 'error' })
    if (!response.ok) throw new Error()
    return response.json()
  }
  const pair = await post('start', {})
  await new Promise((resolve, reject) => {
    const timer = setTimeout(reject, 48000)
    function receive(event) {
      if (event.source !== parent || event.data?.kind !== 'paired' || event.data.challenge !== pair.challenge) return
      clearTimeout(timer)
      window.removeEventListener('message', receive)
      resolve()
    }
    window.addEventListener('message', receive)
    parent.postMessage({ kind: 'pair', challenge: pair.challenge }, '*')
  })
  const { base, tab, media } = await post('claim', pair)
  // Keep the private path out of the document address and history.
  const scope = document.createElement('base')
  scope.href = base
  document.head.appendChild(scope)
  history.replaceState(null, '', '/panel?page=' + encodeURIComponent(tab))
  if (media) {
    const list = await (await fetch('./result')).json()
    document.body.style.cssText = 'margin:0;display:flex;gap:6px;overflow:auto;align-items:center;justify-content:safe center;background:transparent'
    document.getElementById('app').remove()
    for (const [i, type] of list.entries()) {
      const el = document.createElement(type === 'video' ? 'video' : 'img')
      el.controls = true
      el.preload = 'metadata'
      el.src = './media/' + i
      el.style.cssText = 'max-width:100%;height:286px;object-fit:contain;border-radius:10px'
      document.body.appendChild(el)
    }
    parent.postMessage({kind:'loaded'}, '*')
    return
  }
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = './settings.css'
  document.head.appendChild(style)
  await import(new URL('./workbench.js', document.baseURI).href)
}
start().catch(() => parent.postMessage({kind:'failed'}, '*'))

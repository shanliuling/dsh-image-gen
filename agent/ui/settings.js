// Exchange the fragment in the browser only. No credential in URLs, history or MCP replies.
const token = location.hash.slice(1)
const page = new URLSearchParams(location.search).get('page') || 'settings'
history.replaceState(null, '', '/')
fetch('/api/session', {
  method: 'POST', body: '{}',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
}).then(async response => {
  if (!response.ok) throw new Error()
  const { base, preview } = await response.json()
  location.replace(base + '?page=' + encodeURIComponent(page) + (preview ? '#preview=' + encodeURIComponent(preview) : ''))
}).catch(() => { document.querySelector('p').textContent = '本次链接已失效，请重新打开图像工作台。' })

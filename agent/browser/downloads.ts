type OpenGallery = (preview?: string) => Promise<{ opened: boolean }>

// An embedded <a download> has no completion callback. Keep the native
// download and provide a second, explicit route to the same library item.
export function embeddedDownloads(open: OpenGallery) {
  let notice: HTMLDivElement | undefined
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !notice?.contains(event.target)) notice?.remove()
  }, true)
  document.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[download]') : null
    if (!link) return
    const url = new URL(link.href, document.baseURI)
    const preview = link.dataset.galleryId || (url.searchParams.get('download') === '1' ? url.searchParams.get('id') : undefined)
    notice?.remove()
    const box = document.createElement('div')
    notice = box
    box.dataset.downloadNotice = ''
    box.style.cssText = 'position:fixed;z-index:2147483647;bottom:8px;left:50%;transform:translateX(-50%);width:max-content;max-width:96%;padding:10px 12px;border-radius:10px;background:Canvas;color:CanvasText;border:1px solid #8886;box-shadow:0 4px 24px #0003;font:13px/1.6 system-ui;overflow-wrap:anywhere'
    box.onclick = e => e.stopPropagation()
    const message = document.createElement('div')
    message.setAttribute('role', 'status')
    message.textContent = '已请求下载，内嵌窗口无法确认是否保存。找不到文件时可在浏览器下载。'
    const fallback = document.createElement('button')
    fallback.type = 'button'
    fallback.textContent = preview ? '在浏览器查看并下载' : '打开浏览器素材库'
    fallback.style.cssText = 'font:inherit;color:inherit;background:transparent;cursor:pointer;border:1px solid #8886;border-radius:6px;padding:3px 10px;margin:6px 10px 0 0'
    fallback.onclick = async () => {
      fallback.disabled = true
      try {
        const { opened } = await open(preview || undefined)
        message.textContent = opened ? '已请求打开浏览器，请在素材库中点击下载。' : '未能启动浏览器，请检查默认浏览器设置。'
      } catch { message.textContent = '未能打开素材库，请在原项目重新打开工作台。' }
      finally { fallback.disabled = false }
    }
    const close = document.createElement('button')
    close.type = 'button'
    close.textContent = '关闭'
    close.setAttribute('aria-label', '关闭下载提示')
    close.style.cssText = fallback.style.cssText
    close.onclick = () => box.remove()
    box.append(message, fallback, close)
    const dialog = document.querySelector('dialog[open]')
    const slot = !dialog && document.querySelector('[data-download-slot]')
    if (slot) {
      box.style.position = 'static'
      box.style.transform = 'none'
      box.style.margin = '6px auto'
    }
    dialog?.addEventListener('close', () => box.remove(), { once: true })
    const container = slot || dialog || document.body
    container.append(box)
  }, true)
}

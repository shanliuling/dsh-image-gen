import { useEffect, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { videoUrl, type VideoAsset } from '../shared.js'
import type { ConversationNodeDefinitionLike } from './image-result-node.js'
import type { LocaleService } from './gallery-view.js'
import { galleryVideos, subscribeGallery, updateGalleryVideo } from './gallery-store.js'

type Language = 'zh' | 'en'
interface VideoState { asset: VideoAsset; seq: number }

function videoFrom(event: { type: string; data: Record<string, unknown> }): VideoAsset | undefined {
  const data = event.data
  let meta = data.meta as { kind?: string; asset?: VideoAsset } | undefined
  if (event.type === 'tool/ptc-dispatch' && data.name === 'video_result' && !data.isError && Array.isArray(data.content)) {
    const text = data.content.find(block => block?.type === 'text')?.text
    try { meta = { kind: 'dsh-video', asset: JSON.parse(text).asset } } catch { return undefined }
  } else if (event.type !== 'tool/result') return undefined
  const asset = meta?.asset
  if (meta?.kind !== 'dsh-video' || !asset || typeof asset.id !== 'string' || !/^[a-f0-9-]{36}$/.test(asset.id)
    || typeof asset.model !== 'string' || typeof asset.prompt !== 'string' || !Array.isArray(asset.warnings)
    || !asset.warnings.every(w => typeof w === 'string') || ![asset.createdAt, asset.width, asset.height, asset.seconds, asset.bytes].every(Number.isFinite)) return undefined
  return asset
}

// A repeated video_result refers to the same asset and keeps its first chat position.
export const videoDefinition: ConversationNodeDefinitionLike<VideoState> = {
  kind: 'dsh-video-result',
  target: 'chat',
  match(event) {
    const asset = videoFrom(event)
    return asset ? { id: asset.id, role: 'start' } : null
  },
  start(_context, match) { return { asset: videoFrom(match.event)!, seq: match.event.seq } },
  update(context) { return context.state },
  buildViewNode({ key, id, state }) {
    return state ? { key, id, kind: 'dsh-video-result', target: 'chat', location: { kind: 'session' },
      anchorSeq: state.seq, visibility: 'visible', data: state } : null
  },
}

function VideoCard({ asset, lang, gallery = false }: { asset: VideoAsset; lang: Language; gallery?: boolean }) {
  const zh = lang === 'zh'
  const [error, setError] = useState('')
  const url = videoUrl(asset.id)
  useEffect(() => {
    if (!gallery) void updateGalleryVideo(asset).catch(() => setError(zh ? '未能写入画廊' : 'Could not save to Gallery'))
  }, [asset.id, gallery, zh])
  const remove = async () => {
    if (!window.confirm(zh ? '从画廊移除视频？对话附件和工作区文件会保留。' : 'Remove from Gallery? Chat attachments and workspace files will be kept.')) return
    try { await updateGalleryVideo(asset, true) } catch { setError(zh ? '未能移除视频' : 'Could not remove video') }
  }
  return <article className="dsh-ig-video" style={{ minWidth: 0, maxWidth: 640, display: 'grid', gap: 8, paddingBlock: 8, fontSize: 13 }}>
    <video controls playsInline preload={gallery ? 'none' : 'metadata'} src={url} aria-label={asset.prompt}
      onError={() => setError(zh ? '无法播放此视频，请检查附件或下载查看。' : 'Cannot play this video. Check the attachment or try downloading.')}
      style={{ width: '100%', aspectRatio: asset.width + '/' + asset.height, maxHeight: gallery ? 320 : '55vh', background: '#101114', borderRadius: 10 }} />
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ opacity: 0.8, marginRight: 'auto', overflowWrap: 'anywhere' }}>{asset.model} · {asset.width}×{asset.height} · {asset.seconds || '—'}s</span>
      <a href={url + '&download=1'} download={'video-' + asset.id + '.mp4'} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', color: 'inherit' }}>
        <Download size={14} />{zh ? '下载' : 'Download'}
      </a>
      {gallery && <button type="button" onClick={() => void remove()} aria-label={zh ? '从画廊移除' : 'Remove from Gallery'}><Trash2 size={15} /></button>}
    </div>
    {gallery && <div style={{ overflowWrap: 'anywhere' }}>{asset.prompt}</div>}
    {asset.warnings.map((warning, i) => <div key={i} role="note">{warning}</div>)}
    {error && <div role="alert">{error}</div>}
  </article>
}

export function VideoResultNode({ node, locale }: { node: { data: VideoState }; locale?: LocaleService }) {
  return <VideoCard asset={node.data.asset} lang={locale?.getSnapshot?.().active?.startsWith('en') ? 'en' : 'zh'} />
}

export function VideoGallery({ lang }: { lang: Language }) {
  const [items, setItems] = useState<VideoAsset[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    const load = () => void galleryVideos().then(list => { if (active) setItems(list) }, () => { if (active) setFailed(true) })
    load()
    const stop = subscribeGallery(load)
    return () => { active = false; stop() }
  }, [])
  if (failed) return <div role="alert">{lang === 'zh' ? '无法读取视频列表' : 'Could not load videos'}</div>
  if (!items.length) return <div className="dsh-ig-gallery-empty">{lang === 'zh' ? '对话中生成的视频会保存在这里。' : 'Videos delivered in chat appear here.'}</div>
  return <div style={{ display: 'grid', gap: 18, alignItems: 'start', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', padding: 16 }}>
    {items.map(asset => <VideoCard key={asset.id} asset={asset} lang={lang} gallery />)}
  </div>
}

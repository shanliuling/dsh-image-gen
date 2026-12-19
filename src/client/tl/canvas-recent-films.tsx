import { useEffect, useState } from 'react'
import { Play } from 'lucide-react'
import { galleryVideos, isVideo, subscribeGallery, type GalleryVideo } from '../gallery-store.js'
import { galleryRows } from '../gallery-format.js'
import { VideoThumbnail } from '../video-view.js'
import { galleryVideoLanding, startGalleryVideoDrag } from './gallery-image-transfer.js'
import { sendTlLandingToOpenCanvas } from './tl-canvas-bridge.js'

/** Keep the draggable source and the destination visible on the same surface. */
export function CanvasRecentFilms({ zh }: { zh: boolean }) {
  const [videos, setVideos] = useState<GalleryVideo[]>([])
  useEffect(() => {
    let revision = 0
    const refresh = () => {
      const current = ++revision
      void galleryVideos().then(items => {
        if (current !== revision) return
        setVideos(galleryRows(items, false).rows.flatMap(row =>
          isVideo(row.item) && !row.clips ? [row.item] : []).slice(0, 6))
      }).catch(() => {})
    }
    refresh()
    const stop = subscribeGallery(refresh)
    return () => { revision++; stop() }
  }, [])
  if (!videos.length) return null
  const title = zh ? '拖到画布或点击定位' : 'Drag onto canvas or click to locate'
  return <>
    <small className="ig-recent-section">{zh ? '视频作品' : 'Films'}</small>
    {videos.map(video => <button key={video.id} type="button" className="dsh-ig-recent-item ig-canvas-film"
      title={title + ' · ' + video.prompt} draggable onDragStart={e => startGalleryVideoDrag(e, video)}
      onClick={() => sendTlLandingToOpenCanvas({ ...galleryVideoLanding(video), focus: true })}>
      <VideoThumbnail asset={video} />
      <span><Play size={9} fill="currentColor" />{Math.round(video.seconds)}s</span>
    </button>)}
    <small className="ig-recent-section">{zh ? '图片' : 'Images'}</small>
  </>
}

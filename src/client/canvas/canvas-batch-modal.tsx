/**
 * Explicit cost-confirmation modal shown before launching any batch image or
 * video generation run from the infinite canvas.
 */
import { useEffect, type FC } from 'react'
import { AlertTriangle, Clapperboard, ImagePlus, Layers, Settings, Sparkles, X } from 'lucide-react'
import { pickLocaleText, type UiLanguage } from '../locale-language.js'

export interface BatchConfirmItem {
  id: string
  title: string
  subtitle: string
  waveIndex?: number | undefined
  kind?: 'image' | 'video' | undefined
  reviewNote?: string | undefined
}

export interface CanvasBatchConfirmModalProps {
  lang: UiLanguage
  mode: 'images' | 'videos' | 'rework'
  items: readonly BatchConfirmItem[]
  waveCount: number
  totalSeconds?: number | undefined
  waitingCount?: number | undefined
  skippedMissingPromptCount?: number | undefined
  providerLabel: string
  modelLabel: string
  configured: boolean
  /** Optional secondary video channel metadata when `mode === 'rework'` includes both images and videos. */
  videoProviderLabel?: string | undefined
  videoModelLabel?: string | undefined
  videoConfigured?: boolean | undefined
  imageCount?: number | undefined
  videoCount?: number | undefined
  onOpenSettings?: (() => void) | undefined
  onConfirm(): void
  onCancel(): void
}

export const CanvasBatchConfirmModal: FC<CanvasBatchConfirmModalProps> = ({
  lang,
  mode,
  items,
  waveCount,
  totalSeconds,
  waitingCount = 0,
  skippedMissingPromptCount = 0,
  providerLabel,
  modelLabel,
  configured,
  videoProviderLabel,
  videoModelLabel,
  videoConfigured,
  imageCount = 0,
  videoCount = 0,
  onOpenSettings,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const isImages = mode === 'images'
  const isRework = mode === 'rework'
  const hasReworkImages = isRework && imageCount > 0
  const hasReworkVideos = isRework && videoCount > 0
  const effectiveConfigured = isRework
    ? (!hasReworkImages || configured) && (!hasReworkVideos || (videoConfigured ?? configured))
    : configured

  const heading = isRework
    ? pickLocaleText(lang, {
        zh: `确认仅重跑已修改的 ${items.length} 个节点`,
        en: `Rerun ${items.length} AI-modified node${items.length === 1 ? '' : 's'}?`,
      })
    : isImages
      ? pickLocaleText(lang, {
          zh: `确认批量生成 ${items.length} 张首帧草稿`,
          en: `Generate ${items.length} draft keyframes?`,
        })
      : pickLocaleText(lang, {
          zh: `确认依次生成 ${items.length} 段视频镜头`,
          en: `Generate ${items.length} video shots sequentially?`,
        })

  const confirmText = isRework
    ? pickLocaleText(lang, {
        zh: `确认重跑 ${items.length} 个节点`,
        en: `Rerun ${items.length} node${items.length === 1 ? '' : 's'}`,
      })
    : isImages
      ? pickLocaleText(lang, {
          zh: `确认生成 ${items.length} 张首帧`,
          en: `Generate ${items.length} images`,
        })
      : pickLocaleText(lang, {
          zh: `确认生成 ${items.length} 段视频`,
          en: `Generate ${items.length} videos`,
        })

  return (
    <div
      className="dsh-ig-rf-picker-backdrop nodrag nopan"
      onPointerDown={e => e.stopPropagation()}
      onClick={onCancel}
    >
      <div
        className="dsh-ig-rf-picker-modal dsh-ig-rf-batch-modal"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={e => e.stopPropagation()}
      >
        <div className="dsh-ig-rf-picker-header">
          <div className="dsh-ig-rf-batch-title">
            {isRework ? <Sparkles size={16} /> : isImages ? <ImagePlus size={16} /> : <Clapperboard size={16} />}
            <strong>{heading}</strong>
          </div>
          <button
            type="button"
            className="dsh-ig-rf-batch-close"
            aria-label={pickLocaleText(lang, { zh: '关闭', en: 'Close' })}
            onClick={onCancel}
          >
            <X size={15} />
          </button>
        </div>

        <div className="dsh-ig-rf-batch-body">
          <div className="dsh-ig-rf-batch-meta">
            {(!isRework || hasReworkImages) && (
              <div>
                <span className="dsh-ig-rf-batch-meta-label">
                  {isRework
                    ? pickLocaleText(lang, { zh: '生图渠道', en: 'Image provider' })
                    : pickLocaleText(lang, { zh: '当前渠道', en: 'Provider' })}
                </span>
                <span className="dsh-ig-rf-batch-meta-value">
                  {configured
                    ? `${providerLabel}${modelLabel ? ` · ${modelLabel}` : ''}`
                    : pickLocaleText(lang, { zh: '尚未配置可用渠道', en: 'No configured channel' })}
                </span>
              </div>
            )}
            {hasReworkVideos && (
              <div>
                <span className="dsh-ig-rf-batch-meta-label">{pickLocaleText(lang, { zh: '视频渠道', en: 'Video channel' })}</span>
                <span className="dsh-ig-rf-batch-meta-value">
                  {(videoConfigured ?? configured)
                    ? `${videoProviderLabel ?? providerLabel}${(videoModelLabel ?? modelLabel) ? ` · ${videoModelLabel ?? modelLabel}` : ''}`
                    : pickLocaleText(lang, { zh: '尚未配置可用渠道', en: 'No configured channel' })}
                </span>
              </div>
            )}
            <div>
              <span className="dsh-ig-rf-batch-meta-label">{pickLocaleText(lang, { zh: '执行策略', en: 'Schedule' })}</span>
              <span className="dsh-ig-rf-batch-meta-value">
                {isRework
                  ? hasReworkImages && hasReworkVideos
                    ? pickLocaleText(lang, {
                        zh: `先重跑 ${imageCount} 张首帧（${waveCount} 轮），再依次重跑 ${videoCount} 段视频（约 ${totalSeconds ?? 0}s）`,
                        en: `${imageCount} image(s) first (${waveCount} wave${waveCount === 1 ? '' : 's'}), then ${videoCount} video(s) (~${totalSeconds ?? 0}s)`,
                      })
                    : hasReworkImages
                      ? pickLocaleText(lang, {
                          zh: `定向重跑 ${imageCount} 张首帧 · 旧版本自动保留`,
                          en: `Rerun ${imageCount} image(s) · previous versions kept`,
                        })
                      : pickLocaleText(lang, {
                          zh: `依次重跑 ${videoCount} 段视频（约 ${totalSeconds ?? 0}s）· 旧版本自动保留`,
                          en: `Rerun ${videoCount} video(s) (~${totalSeconds ?? 0}s) · previous versions kept`,
                        })
                  : isImages
                    ? waveCount > 1
                      ? pickLocaleText(lang, {
                          zh: `按 ${waveCount} 轮依赖顺序执行（每轮最多 2 路并发）`,
                          en: `${waveCount} DAG waves (max 2 concurrent)`,
                        })
                      : pickLocaleText(lang, {
                          zh: '受控并发（最多 2 路）',
                          en: 'Max 2 concurrent',
                        })
                    : pickLocaleText(lang, {
                        zh: `串行生成 · 共约 ${totalSeconds ?? 0} 秒`,
                        en: `Sequential · ~${totalSeconds ?? 0}s total`,
                      })}
              </span>
            </div>
          </div>

          {!effectiveConfigured && (
            <div className="dsh-ig-rf-batch-warn is-error">
              <AlertTriangle size={14} />
              <span>
                {isRework
                  ? pickLocaleText(lang, { zh: '请先在插件设置中配置对应的图片 / 视频渠道后再重跑。', en: 'Configure the required image/video provider in plugin settings first.' })
                  : isImages
                    ? pickLocaleText(lang, { zh: '请先在插件设置中配置图片生成渠道后再批量运行。', en: 'Configure an image provider in plugin settings first.' })
                    : pickLocaleText(lang, { zh: '请先在插件设置中配置视频生成渠道后再批量运行。', en: 'Configure a video channel in plugin settings first.' })}
              </span>
              {onOpenSettings !== undefined && (
                <button type="button" onClick={() => { onCancel(); onOpenSettings() }}>
                  <Settings size={12} />
                  <span>{pickLocaleText(lang, { zh: '去配置', en: 'Settings' })}</span>
                </button>
              )}
            </div>
          )}

          {isImages && waveCount > 1 && (
            <div className="dsh-ig-rf-batch-warn is-info">
              <Layers size={14} />
              <span>
                {pickLocaleText(lang, {
                  zh: `检测到参考链依赖，将分 ${waveCount} 轮依次生成，确保后续镜头复用刚生成的上游首帧。`,
                  en: `Reference chain detected: running in ${waveCount} sequential waves so downstream shots inherit freshly generated frames.`,
                })}
              </span>
            </div>
          )}

          {!isImages && waitingCount > 0 && (
            <div className="dsh-ig-rf-batch-warn">
              <AlertTriangle size={14} />
              <span>
                {pickLocaleText(lang, {
                  zh: `另有 ${waitingCount} 段视频依赖尚未生成的首/尾帧草稿，本次已自动跳过；请先批量生成首帧。`,
                  en: `${waitingCount} video shot(s) depend on empty draft keyframes and were skipped. Generate keyframes first.`,
                })}
              </span>
            </div>
          )}

          {skippedMissingPromptCount > 0 && (
            <div className="dsh-ig-rf-batch-warn">
              <AlertTriangle size={14} />
              <span>
                {pickLocaleText(lang, {
                  zh: `已跳过 ${skippedMissingPromptCount} 个缺少提示词的空白草稿。`,
                  en: `Skipped ${skippedMissingPromptCount} blank draft(s) with no prompt.`,
                })}
              </span>
            </div>
          )}

          <div className="dsh-ig-rf-batch-list">
            {items.map((item, idx) => (
              <div key={item.id} className="dsh-ig-rf-batch-item">
                <span className="dsh-ig-rf-batch-item-idx">{idx + 1}</span>
                <div className="dsh-ig-rf-batch-item-text">
                  <div className="dsh-ig-rf-batch-item-head">
                    <strong>{item.title}</strong>
                    {isRework && item.kind !== undefined && (
                      <span className={`dsh-ig-rf-batch-wave-tag${item.kind === 'video' ? ' is-video' : ''}`}>
                        {item.kind === 'video'
                          ? pickLocaleText(lang, { zh: '视频', en: 'Video' })
                          : pickLocaleText(lang, { zh: '首帧', en: 'Keyframe' })}
                      </span>
                    )}
                    {(isImages || isRework) && waveCount > 1 && item.waveIndex !== undefined && (
                      <span className="dsh-ig-rf-batch-wave-tag">
                        {pickLocaleText(lang, { zh: `第 ${item.waveIndex + 1} 轮`, en: `Wave ${item.waveIndex + 1}` })}
                      </span>
                    )}
                  </div>
                  {item.reviewNote && (
                    <span className="dsh-ig-rf-batch-review-note">
                      {pickLocaleText(lang, { zh: `审片理由：${item.reviewNote}`, en: `Review: ${item.reviewNote}` })}
                    </span>
                  )}
                  <span className="dsh-ig-rf-batch-item-sub">{item.subtitle}</span>
                </div>
              </div>
            ))}
          </div>

          <p className="dsh-ig-rf-batch-note">
            {pickLocaleText(lang, {
              zh: '每次调用会按所选渠道计费；运行中随时可点顶部「停止剩余」阻止未开始的任务。',
              en: 'Each item bills against your configured provider. You can stop remaining queued items at any time.',
            })}
          </p>
        </div>

        <div className="dsh-ig-rf-picker-footer">
          <button type="button" className="dsh-ig-rf-picker-cancel-btn" onClick={onCancel}>
            {pickLocaleText(lang, { zh: '取消', en: 'Cancel' })}
          </button>
          <button
            type="button"
            className="dsh-ig-rf-batch-confirm-btn"
            disabled={!effectiveConfigured || items.length === 0}
            onClick={onConfirm}
          >
            <Sparkles size={13} />
            <span>{confirmText}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

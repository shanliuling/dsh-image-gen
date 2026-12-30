import { useRef, useState, useLayoutEffect, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, Copy, ImageIcon, PanelRight, PanelRightClose, X } from 'lucide-react'
import { galleryT } from './gallery-i18n.js'
import { pickLocaleText, type UiLanguage } from './locale-language.js'
import { StudioToast, useStudioToast } from './studio-nav.js'

interface ViewerProps {
  lang: UiLanguage
  video?: boolean
  title?: string
  provider?: string
  model?: string
  size?: string
  prompt: string
  warnings?: readonly string[]
  position?: number
  total?: number
  previous?: (() => void) | undefined
  next?: (() => void) | undefined
  close: () => void
  actions?: ReactNode
  children: ReactNode
}

/** The caller owns media, loading and gallery navigation, including any nested confirmation dialog. */
export function StudioViewer({
  lang,
  video,
  title,
  provider,
  model,
  size,
  prompt,
  warnings,
  position,
  total,
  previous,
  next,
  close,
  actions,
  children,
}: ViewerProps) {
  const [details, setDetails] = useState(true)
  const [notice, notify] = useStudioToast()
  const closeButton = useRef<HTMLButtonElement>(null)
  const t = galleryT(lang)
  const label = title || (video ? t('videos') : t('images'))
  useLayoutEffect(() => {
    const original = document.activeElement
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      if (original instanceof HTMLElement && original.isConnected) original.focus({ preventScroll: true })
    }
  }, [])
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      notify(t('copiedPrompt'))
    } catch {
      notify(t('copyFailed'))
    }
  }
  return (
    <div
      className={'dsh-ig-lightbox-backdrop ig-viewer' + (details ? ' with-details' : '')}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={close}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return
        const stops = e.currentTarget.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],video[controls],[tabindex="0"]',
        )
        const start = stops[0],
          end = stops[stops.length - 1]
        if (e.shiftKey && e.target === start) {
          e.preventDefault()
          end?.focus()
        }
        if (!e.shiftKey && e.target === end) {
          e.preventDefault()
          start?.focus()
        }
      }}
    >
      <div className="dsh-ig-lightbox-topbar" onClick={(e) => e.stopPropagation()}>
        <div className="dsh-ig-lightbox-meta">
          {video ? <Clapperboard size={18} /> : <ImageIcon size={18} />}
          <span>{label}</span>
          {!!total && !!position && (
            <span aria-live="polite" className="dsh-ig-lightbox-counter">
              {position} / {total}
            </span>
          )}
        </div>
        <button
          type="button"
          className="ig-viewer-toggle"
          aria-expanded={details}
          onClick={() => setDetails((open) => !open)}
        >
          {details ? <PanelRightClose size={17} /> : <PanelRight size={17} />}
          {pickLocaleText(lang, { zh: '详情', en: 'Details', fr: 'Détails', ru: 'Подробности' })}
        </button>
        <button
          ref={closeButton}
          type="button"
          className="dsh-ig-lightbox-close-btn"
          aria-label={t('close')}
          title={t('close')}
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
      <div className="ig-viewer-stage">
        {(previous || next) && (
          <>
            <button
              type="button"
              className="dsh-ig-lightbox-nav-btn dsh-ig-lightbox-nav-prev"
              title={t('prevImage')}
              disabled={!previous}
              onClick={(e) => {
                e.stopPropagation()
                previous?.()
              }}
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              className="dsh-ig-lightbox-nav-btn dsh-ig-lightbox-nav-next"
              title={t('nextImage')}
              disabled={!next}
              onClick={(e) => {
                e.stopPropagation()
                next?.()
              }}
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}
        {children}
      </div>
      {details && (
        <aside className="dsh-ig-lightbox-bottombar" onClick={(e) => e.stopPropagation()}>
          {(provider || model || size) && (
            <div className="ig-viewer-meta">
              {provider && <span className="dsh-ig-tag">{provider}</span>}
              {model && <span className="dsh-ig-tag dsh-ig-tag-model">{model}</span>}
              {size && <span className="dsh-ig-tag">{size}</span>}
            </div>
          )}
          <div className="ig-viewer-label">
            <h3>{pickLocaleText(lang, { zh: '提示词', en: 'Prompt', fr: 'Prompt', ru: 'Промпт' })}</h3>
            <button
              type="button"
              className="dsh-ig-lightbox-btn"
              disabled={!prompt}
              title={t('copyPpt')}
              onClick={copyPrompt}
            >
              <Copy size={14} />
              <span>{lang === 'zh' ? '复制' : t('copyPpt')}</span>
            </button>
          </div>
          <div className="ig-viewer-copy" key={position} tabIndex={0}>
            <div className="dsh-ig-lightbox-prompt-text">
              {prompt ||
                pickLocaleText(lang, {
                  zh: '没有保存提示词',
                  en: 'No prompt saved',
                  fr: 'Aucun prompt',
                  ru: 'Нет промпта',
                })}
            </div>
            {warnings?.map((warning, i) => (
              <div key={i} role="note" className="dsh-ig-lightbox-prompt-text">
                {warning}
              </div>
            ))}
          </div>
          {actions && <div className="dsh-ig-lightbox-actions">{actions}</div>}
        </aside>
      )}
      {notice && <StudioToast message={notice} />}
    </div>
  )
}

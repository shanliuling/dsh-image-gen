import { Transfer } from './creation-home.js'
import { createContext, useContext, useEffect, useRef, type FC, type ReactNode, type Ref } from 'react'
import { ArrowUpRight, Clapperboard, Frame, MessageCircle, Palette, PanelRightClose, TextCursorInput } from 'lucide-react'
import type { UiLanguage } from './locale-language.js'

// The minimum supported DSH predates factories. Keep these runtime faces local
// and optional on the global entry so old hosts can still load the bundle.
interface ChatViewProps {
  renderSlot(name: 'conversation.session', props: { view: 'chat' }): ReactNode
  useSession<T>(select: (state: { blank: boolean; running: boolean; promptAttempted: boolean; openState: string }) => T): T
  useConversation<T>(select: (state: { activeTargets: ReadonlySet<unknown> }) => T): T
  useInput<T>(select: (state: { phase: string; draft: string }) => T): T
  inputActions: NonNullable<import('./gallery-view.js').GalleryViewTabProps['inputActions']> & { captureInsertion(): unknown; insertText(text: string, position: unknown): boolean }
}

export type RenderConversation = (
  name: 'conversation.content',
  props: { variant: 'embedded'; phase: 'active'; hero: false; onWorkspaceSelected(): Promise<void> },
  options: { slots: { views: FC<ChatViewProps> }; fallback: ReactNode },
) => ReactNode

interface AssistantWorkspace {
  workspaceId?: string
  sessionIds?: readonly string[]
}

/** Never let the gallery's last-known workspace or retained session stand in for an active conversation. */
export function assistantSession(selected: string | undefined, workspace: AssistantWorkspace | null | undefined): string | undefined {
  return selected && workspace?.workspaceId && workspace.sessionIds?.includes(selected) ? selected : undefined
}

const copy = {
  zh: {
    label: 'AI 助手', close: '收起 AI 助手', full: '打开完整会话', untitled: '新会话',
    loading: '正在加载会话…',
    choose: '请在 DSH 侧边栏选择当前工作区的会话，再打开视觉创作。',
    unavailable: '当前 DSH 不支持内嵌对话，请打开完整会话。',
    welcome: '一起构思画面', hint: '选个起点，再补充你的想法。',
    ideas: ['探索画面风格', '优化生图提示词', '规划短片分镜'],
    prompts: ['请为我的创意提供三种不同的视觉风格，分别说明构图、色彩和光线。我的想法是', '请帮我优化下面的生图提示词，保留主体特征，补充构图和光线细节。原提示词是', '请帮我把这个想法拆成一组短片分镜，写出每个镜头的时长、画面和运镜。我的想法是'],
  },
  en: {
    label: 'AI assistant', close: 'Close AI assistant', full: 'Open full conversation', untitled: 'New conversation',
    loading: 'Loading conversation…',
    choose: 'Select a conversation in this workspace in the DSH sidebar, then reopen Visual Studio.',
    unavailable: 'Embedded chat is unavailable in this version of DSH. Open the full conversation instead.',
    welcome: 'Shape your next idea', hint: 'Choose a starting point for your draft.',
    ideas: ['Explore visual styles', 'Refine an image prompt', 'Plan a storyboard'],
    prompts: ['Suggest three visual styles with composition, color and lighting for this idea. ', 'Refine this image prompt. Preserve the subject and add composition and lighting details. ', 'Turn this idea into a storyboard with shot lengths, visuals and camera movement. '],
  },
  fr: {
    label: 'Assistant IA', close: 'Fermer l’assistant', full: 'Ouvrir la conversation', untitled: 'Nouvelle conversation',
    loading: 'Chargement de la conversation…',
    choose: 'Choisissez une conversation de cet espace dans DSH, puis rouvrez le studio.',
    unavailable: 'Ce DSH ne prend pas en charge la discussion intégrée. Ouvrez la conversation complète.',
    welcome: 'Imaginons la suite', hint: 'Choisissez une piste pour votre brouillon.',
    ideas: ['Explorer des styles', 'Améliorer le prompt', 'Créer un storyboard'],
    prompts: ['Propose trois styles avec composition, couleurs et lumière pour cette idée. ', 'Améliore ce prompt en préservant le sujet et en précisant la composition et la lumière. ', 'Crée un storyboard avec durée, cadrage et mouvement de caméra pour cette idée. '],
  },
  ru: {
    label: 'ИИ-помощник', close: 'Закрыть помощника', full: 'Открыть чат', untitled: 'Новый чат',
    loading: 'Загрузка чата…',
    choose: 'Выберите чат в этой рабочей области DSH и снова откройте студию.',
    unavailable: 'Встроенный чат недоступен в этой версии DSH. Откройте полный чат.',
    welcome: 'Обсудим идею', hint: 'Выберите тему для черновика.',
    ideas: ['Подобрать стиль', 'Улучшить промпт', 'Создать раскадровку'],
    prompts: ['Предложи три стиля с описанием композиции, цвета и света для моей идеи. ', 'Улучши промпт, сохранив главный объект и уточнив композицию и свет. ', 'Подготовь раскадровку с длительностью, планом и движением камеры для моей идеи. '],
  },
}

const Language = createContext<UiLanguage>('zh')
const topicIcons = [Palette, TextCursorInput, Clapperboard]

/** A pair of overlapping storyboard frames, shared by the launcher and blank conversation. */
function Frames() {
  return <svg className="ig-assistant-frames" viewBox="0 0 96 72" fill="none" aria-hidden="true">
    <g transform="rotate(-12 40 34)">
      <rect x="10" y="11" width="59" height="44" rx="8" fill="var(--igx-dim)" />
      <rect x="14" y="15" width="51" height="36" rx="5" fill="var(--igx-paper)" />
      <circle cx="26" cy="26" r="6" fill="var(--igx-fg)" />
      <path d="M14 46 32 32l18 19H19a5 5 0 0 1-5-5Z" fill="var(--igx-dim)" />
    </g>
    <g transform="rotate(8 58 42)">
      <rect x="28" y="19" width="59" height="45" rx="9" fill="var(--ig-surface)" stroke="var(--ig-surface)" strokeWidth="4" />
      <rect x="28" y="19" width="59" height="45" rx="9" fill="var(--igx-ink)" />
      <path d="M28 53Q48 28 68 47L84 61q-2 3-7 3H37a9 9 0 0 1-9-9Z" fill="var(--igx-invert)" opacity=".16" />
      <path d="M53 34q0-3 3-1l12 7q3 1.8 0 3.5l-12 7q-3 2-3-1Z" fill="var(--igx-invert)" />
    </g>
  </svg>
}

/** Stable slot identity keeps the chat and the input's draft persistence mounted while typing. */
export function AssistantChatView({ renderSlot, useSession, useConversation, useInput, inputActions }: ChatViewProps) {
  const t = copy[useContext(Language)]
  const blank = useSession(s => s.blank && !s.running && !s.promptAttempted && s.openState === 'open')
  const idle = useConversation(s => s.activeTargets.size === 0)
  const value=useInput(s=>s.draft)
  const phase=useInput(s=>s.phase)
  const empty=phase==='plain'&&!value
  return <>
    <Transfer inputActions={inputActions} value={value} phase={phase}/>
    {blank && idle && <div className="ig-assistant-intro">
      <Frames />
      <h3>{t.welcome}</h3>
      {empty && typeof inputActions.insertText === 'function' && <>
        <p>{t.hint}</p>
        <div className="ig-assistant-topics">
          {topicIcons.map((Icon, i) => <button type="button" key={i} onClick={event => {
            const panel = event.currentTarget.closest('.ig-assistant')
            if (inputActions.insertText(t.prompts[i]!, inputActions.captureInsertion())) {
              panel?.querySelector<HTMLElement>('[data-composer-seat] [role="textbox"]')?.focus()
            }
          }}>
            <Icon size={16} aria-hidden="true" />{t.ideas[i]}<ArrowUpRight size={14} aria-hidden="true" />
          </button>)}
        </div>
      </>}
    </div>}
    {renderSlot('conversation.session', { view: 'chat' })}
  </>
}

export function AssistantToggle({ lang, open, onToggle, panelId, buttonRef }: {
  lang: UiLanguage; open: boolean; onToggle(): void; panelId: string; buttonRef: Ref<HTMLButtonElement>
}) {
  const t = copy[lang]
  return <button type="button" ref={buttonRef} className="ig-assistant-toggle nokey" onClick={onToggle}
    aria-expanded={open} aria-controls={open ? panelId : undefined} aria-label={t.label} title={open ? t.close : t.label}>
    <Frames /><span>{t.label}</span>
  </button>
}

interface AssistantProps {
  lang: UiLanguage
  loading: boolean
  panelId: string
  sessionId: string | undefined
  title: string | undefined
  renderFactorySlot: RenderConversation
  onClose(): void
  onOpenFull(): void
}

export function StudioAssistant({ lang, loading, panelId, sessionId, title, renderFactorySlot, onClose, onOpenFull }: AssistantProps) {
  const t = copy[lang]
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }) }, [])
  const notice = (message: string) => <div className="ig-assistant-notice">
    <Frame size={24} aria-hidden="true" /><p>{message}</p>
    <button type="button" onClick={onOpenFull}>{t.full}<ArrowUpRight size={15} aria-hidden="true" /></button>
  </div>
  const content = () => {
    if (sessionId === undefined) {
      if (loading) return <div className="ig-assistant-notice" role="status"><Frames />{t.loading}</div>
      return notice(t.choose)
    }
    return renderFactorySlot('conversation.content', {
      // Dock the native input even in a blank conversation. Workspace choice stays with DSH.
      variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: async () => {},
    }, { slots: { views: AssistantChatView }, fallback: notice(t.unavailable) })
  }
  return <aside id={panelId} className="ig-assistant nokey" tabIndex={-1} aria-label={t.label}>
    <div className="ig-assistant-header">
      <MessageCircle size={16} aria-hidden="true" />
      <strong title={title}>{title || (sessionId ? t.untitled : t.label)}</strong>
      <button type="button" onClick={onOpenFull} aria-label={t.full} title={t.full}><ArrowUpRight size={17} /></button>
      <button type="button" ref={closeRef} onClick={onClose} aria-label={t.close} title={t.close}><PanelRightClose size={16} /></button>
    </div>
    <Language.Provider value={lang}>{content()}</Language.Provider>
  </aside>
}

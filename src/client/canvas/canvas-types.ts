/**
 * Core types for the React Flow + perfect-freehand infinite canvas.
 */
import type { Edge, Node, Viewport } from '@xyflow/react'
import type { ImageGenerationOptions } from './canvas-composer.js'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { CanvasEdgeRole, CanvasSectionColor, StudioProvider, StudioProviderProfile, VideoAsset, VideoProvider, StudioWatermark, VideoStudioInput } from '../../shared.js'

export type { CanvasEdgeRole, CanvasSectionColor } from '../../shared.js'

export type CanvasTool = 'select' | 'hand' | 'draw' | 'eraser' | 'arrow' | 'note'

export interface CanvasEdgeData extends Record<string, unknown> {
  role?: CanvasEdgeRole | undefined
}

/** One freehand stroke stored in node-local coordinates with optional pressure. */
export interface CanvasStroke {
  id: string
  points: [number, number, number][]
  color: string
  size: number
}

export interface CanvasPendingMaskJob {
  jobId: string
  kind: 'erase' | 'redraw'
  startedAt: number
  status: 'running' | 'error'
  error?: string
}

/** One historical generation/version snapshot inside an ImageNode. */
export interface CanvasImageVersion {
  src: string
  attachment?: ImageAttachmentRef | undefined
  attachmentId?: string | undefined
  galleryId?: string | undefined
  prompt?: string | undefined
  provider?: string | undefined
  model?: string | undefined
  naturalWidth?: number | undefined
  naturalHeight?: number | undefined
  createdAt: number
}

export interface CanvasImageGeneratingState {
  startedAt: number
  error?: string | undefined
  unknown?: import('./canvas-image-job.js').UnknownResult | undefined
  job?: { id: string; nodeId: string; prompt: string; options: ImageGenerationOptions }
}

/** Tracks an Agent visual-review prompt rewrite so the canvas can offer targeted rework. */
export interface CanvasAgentRevision {
  note?: string | undefined
  previousPrompt?: string | undefined
  updatedAt: number
}

export interface CanvasImageSettings {
  /** Persist resets through serialization and subsequent edits. */
  inheritSaved?: false
  resolution?: string | undefined
  generationQuality?: string | undefined
  watermark?: StudioWatermark | undefined
  seed?: string | undefined
  gif?: { frames: string; duration: string } | undefined
}

export interface CanvasImageNodeData extends Record<string, unknown> {
  kind: 'image'
  sectionId?: string | undefined
  galleryId?: string | undefined
  attachmentId?: string | undefined
  attachment?: ImageAttachmentRef | undefined
  /** Data URL for local imports/pasted files, or cached object/data URL. Empty blob URLs are rehydrated from `attachment`. */
  src: string
  name?: string | undefined
  title?: string | undefined
  ratio?: string | undefined
  quality?: string | undefined
  batchCount?: 1 | 2 | 4 | undefined
  /** Next generation settings, separate from the active version's provenance. */
  generationTarget?: string | undefined
  generationModel?: string | undefined
  imageSettings?: CanvasImageSettings | undefined
  inputImages?: ImageAttachmentRef[] | undefined
  resultSeed?: number | undefined
  naturalWidth: number
  naturalHeight: number
  prompt?: string | undefined
  provider?: string | undefined
  model?: string | undefined
  locked?: boolean | undefined
  /** Version stack preserved when regenerating inside the same ImageNode. */
  versions?: CanvasImageVersion[] | undefined
  activeVersion?: number | undefined
  /** Inline generation state driven by the floating bottom capsule bar. */
  generating?: CanvasImageGeneratingState | undefined
  /** Background erase/redraw placeholder metadata while a job is running or failed. */
  pending?: CanvasPendingMaskJob | undefined
  /** Present when Agent review rewrote this node's prompt/ratio via canvas_mutate. */
  agentRevision?: CanvasAgentRevision | undefined
}

export interface CanvasPromptNodeData extends Record<string, unknown> {
  kind: 'prompt'
  sectionId?: string | undefined
  title: string
  prompt: string
  imageSrc?: string | undefined
  attachment?: ImageAttachmentRef | undefined
  attachmentId?: string | undefined
  naturalWidth?: number | undefined
  naturalHeight?: number | undefined
}

export type CanvasVideoStatus =
  | 'idle'
  | 'submitting'
  | 'processing'
  | 'downloading'
  | 'completed'
  | 'failed'
  | 'timeout'

/** One generated take preserved inside a unified VideoNode. */
export interface CanvasVideoVersion {
  asset: VideoAsset
  planId?: string | undefined
  prompt: string
  createdAt: number
}

export interface CanvasVideoNodeData extends Record<string, unknown> {
  kind: 'video'
  sectionId?: string | undefined
  title: string
  prompt: string
  provider?: VideoProvider | undefined
  channel?: string | undefined
  model?: string | undefined
  size: string
  seconds?: string | undefined
  story?: { shots: string[]; shotSeconds: number[]; shotFrames?: (ImageAttachmentRef | null)[] } | undefined
  frames?: Pick<VideoStudioInput, 'firstFrame' | 'lastFrame' | 'reference'> | undefined
  /** A server-created draft for reusing unchanged clips. Never store channel credentials. */
  reuseDraft?: { id: string; revision: number; model: string; input: VideoStudioInput; indices: number[] } | undefined
  /** Durable backend plan ID used strictly for read-only polling / resume on reload. */
  planId?: string | undefined
  status: CanvasVideoStatus
  progress?: number | undefined
  startedAt?: number | undefined
  error?: string | undefined
  resumable?: boolean | undefined
  /** Marked true when an upstream prompt/image changes; never auto-triggers paid generation. */
  stale?: boolean | undefined
  /** True for final merged films assembled from multiple shot clips. */
  isFilm?: boolean | undefined
  /** Present when Agent review rewrote this node's prompt/ratio/seconds via canvas_mutate. */
  agentRevision?: CanvasAgentRevision | undefined
  asset?: VideoAsset | undefined
  versions?: CanvasVideoVersion[] | undefined
  activeVersion?: number | undefined
}

export interface CanvasDrawNodeData extends Record<string, unknown> {
  kind: 'draw'
  sectionId?: string | undefined
  strokes: CanvasStroke[]
}

export interface CanvasNoteNodeData extends Record<string, unknown> {
  kind: 'note'
  sectionId?: string | undefined
  text: string
  bgColor?: string
}

export interface CanvasTextNodeData extends Record<string, unknown> {
  kind: 'text'
  sectionId?: string | undefined
  text: string
  color?: string | undefined
  fontSize?: number | undefined
}

export interface CanvasGeoNodeData extends Record<string, unknown> {
  kind: 'geo'
  sectionId?: string | undefined
  shape: 'rect' | 'ellipse'
  color: string
  strokeWidth: number
  label?: string
}

export interface CanvasArrowNodeData extends Record<string, unknown> {
  kind: 'arrow'
  sectionId?: string | undefined
  /** Start point (tail) in node-local coordinates relative to node.position. */
  startX: number
  startY: number
  /** End point (arrowhead tip) in node-local coordinates relative to node.position. */
  endX: number
  endY: number
  color: string
  strokeWidth: number
}

export interface CanvasSectionNodeData extends Record<string, unknown> {
  kind: 'section'
  title: string
  color?: CanvasSectionColor | undefined
}

export type CanvasImageNode = Node<CanvasImageNodeData, 'image'>
export type CanvasPromptNode = Node<CanvasPromptNodeData, 'prompt'>
export type CanvasVideoNode = Node<CanvasVideoNodeData, 'video'>
export type CanvasDrawNode = Node<CanvasDrawNodeData, 'draw'>
export type CanvasNoteNode = Node<CanvasNoteNodeData, 'note'>
export type CanvasTextNode = Node<CanvasTextNodeData, 'text'>
export type CanvasGeoNode = Node<CanvasGeoNodeData, 'geo'>
export type CanvasArrowNode = Node<CanvasArrowNodeData, 'arrow'>
export type CanvasSectionNode = Node<CanvasSectionNodeData, 'section'>

export type CanvasNode =
  | CanvasImageNode
  | CanvasPromptNode
  | CanvasVideoNode
  | CanvasDrawNode
  | CanvasNoteNode
  | CanvasTextNode
  | CanvasGeoNode
  | CanvasArrowNode
  | CanvasSectionNode

export interface CanvasDocumentV1 {
  version: 1
  nodes: CanvasNode[]
  edges: Edge[]
  viewport: Viewport
  updatedAt: number
}

export interface CanvasEraseForm {
  provider: StudioProvider
  channel?: string | undefined
  model: string
  quality: string
  resolution: string
  generationQuality: string
}

export interface CanvasEraseTarget {
  profile: StudioProviderProfile
  form: CanvasEraseForm
  workspaceId?: string | undefined
  workspacePath?: string | undefined
}

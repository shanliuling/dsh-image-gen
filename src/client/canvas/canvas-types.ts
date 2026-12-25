/**
 * Core types for the React Flow + perfect-freehand infinite canvas.
 */
import type { Edge, Node, Viewport } from '@xyflow/react'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { StudioProvider, StudioProviderProfile } from '../../shared.js'

export type CanvasTool = 'select' | 'hand' | 'draw' | 'eraser' | 'rect' | 'note'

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

export interface CanvasImageNodeData extends Record<string, unknown> {
  kind: 'image'
  galleryId?: string
  attachmentId?: string
  attachment?: ImageAttachmentRef
  /** Data URL for local imports/pasted files, or cached object/data URL. Empty blob URLs are rehydrated from `attachment`. */
  src: string
  name?: string
  naturalWidth: number
  naturalHeight: number
  prompt?: string
  provider?: string
  model?: string
  locked?: boolean
  /** Background erase/redraw placeholder metadata while a job is running or failed. */
  pending?: CanvasPendingMaskJob
}

export interface CanvasDrawNodeData extends Record<string, unknown> {
  kind: 'draw'
  strokes: CanvasStroke[]
}

export interface CanvasNoteNodeData extends Record<string, unknown> {
  kind: 'note'
  text: string
  bgColor?: string
}

export interface CanvasGeoNodeData extends Record<string, unknown> {
  kind: 'geo'
  shape: 'rect' | 'ellipse'
  color: string
  strokeWidth: number
  label?: string
}

export type CanvasImageNode = Node<CanvasImageNodeData, 'image'>
export type CanvasDrawNode = Node<CanvasDrawNodeData, 'draw'>
export type CanvasNoteNode = Node<CanvasNoteNodeData, 'note'>
export type CanvasGeoNode = Node<CanvasGeoNodeData, 'geo'>

export type CanvasNode =
  | CanvasImageNode
  | CanvasDrawNode
  | CanvasNoteNode
  | CanvasGeoNode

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

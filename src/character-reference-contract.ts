/** Runtime-neutral contracts shared by the DSH route and browser client. */

export const CHARACTER_REFERENCE_SOURCE_ID = 'character-reference'
export const CHARACTER_REFERENCE_SOURCE_VERSION = '72449de0fbc2cf0abec41d1c1adcf91ee59754ba'
export const CHARACTER_REFERENCE_SOURCE_REPOSITORY = 'https://github.com/anhao/ai-pose-gallery-zh'

export type CharacterReferenceKind = 'portrait' | 'costume' | 'pose'
export type CharacterReferenceImageVariant = 'thumbnail' | 'original' | 'depth-thumbnail' | 'depth-original'

export interface CharacterReferenceItem {
  id: string
  kind: CharacterReferenceKind
  title: string
  subtitle: string
  category: string
  tags: string[]
  searchText: string
  prompt: string
  thumbnailUrl?: string
  imageUrl?: string
  depthThumbnailUrl?: string
  depthImageUrl?: string
  sensitive?: boolean
  source?: string
}

/** Catalog shape returned to the browser. All image URLs stay server-side. */
export type PublicCharacterReferenceItem = Omit<CharacterReferenceItem, 'thumbnailUrl' | 'imageUrl' | 'depthThumbnailUrl' | 'depthImageUrl'>

export interface CharacterReferenceCatalog {
  schemaVersion: 1
  sourceId: typeof CHARACTER_REFERENCE_SOURCE_ID
  version: string
  repository: string
  items: CharacterReferenceItem[]
  counts: Record<CharacterReferenceKind, number>
}

export interface PublicCharacterReferenceCatalog {
  schemaVersion: 1
  sourceId: typeof CHARACTER_REFERENCE_SOURCE_ID
  version: string
  repository: string
  items: PublicCharacterReferenceItem[]
  counts: Record<CharacterReferenceKind, number>
}

export interface CharacterRecipeSelection {
  portrait?: PublicCharacterReferenceItem
  costume?: PublicCharacterReferenceItem
  pose?: PublicCharacterReferenceItem
  poseVariant?: 'standard' | 'depth'
}

export function buildCharacterReferencePrompt(selection: CharacterRecipeSelection, extraPrompt = ''): string {
  const lines: string[] = [
    '根据以下角色参考图进行创作，并保持各参考图之间的角色一致性。',
  ]
  if (selection.portrait !== undefined) lines.push(`第1张是人像参考图。保持人物身份、脸部特征、发型和整体气质。${selection.portrait.prompt}`)
  if (selection.costume !== undefined) lines.push(`第2张是服装参考图。保持服装的款式、颜色、材质和关键细节。${selection.costume.prompt}`)
  if (selection.pose !== undefined) {
    const poseMode = selection.poseVariant === 'depth' ? '使用 Depth 深度图理解身体结构、动作和视角。' : '使用素体白模理解身体结构、动作和视角。'
    lines.push(`第3张是姿势参考图。${poseMode}${selection.pose.prompt}`)
  }
  lines.push('除非用户另有要求，不要改变人物身份，不要替换服装，不要偏离参考姿势。')
  if (extraPrompt.trim()) lines.push(`用户补充要求：${extraPrompt.trim()}`)
  else lines.push('请补充场景、画面风格、光线和构图。')
  return lines.join('\n')
}

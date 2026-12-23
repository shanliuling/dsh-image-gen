/**
 * Copy for the Cloud Image Studio, kept in its own module so community locale
 * overlays can type-check against `StudioCopyKey` without importing React views.
 */
import { lookupLocaleText, type LocaleDictionary, type UiLanguage } from './locale-language.js'
import { studioFr } from './locales/studio-fr.js'
import { studioRu } from './locales/studio-ru.js'

const STUDIO_BASE = {
  zh: {
    title: '云端生图工作台', configured: 'API 已配置', unconfigured: '未配置', recent: '最近生成', empty: '暂无生成历史',
    railTabRecent: '最新生成', railTabFavorites: '收藏', favImages: '收藏图片', favPrompts: '收藏提示词',
    favNewFolder: '新建文件夹', favFolderPlaceholder: '文件夹名称', favCreate: '创建', favCancel: '取消',
    favMoveTo: '移动到文件夹', favNoFolder: '未分组', favMove: '移动', favDeleteFolder: '删除文件夹',
    favEditPrompt: '编辑提示词', favUse: '使用', favSave: '保存', favEditPromptPlaceholder: '输入提示词内容…', favFolder: '所属文件夹',
    favEmptyImages: '在图片操作区点「收藏」后，图片会显示在这里', favEmptyPrompts: '点提示词输入框旁的「☆ 收藏」后，提示词会显示在这里',
    favoritePrompt: '收藏提示词', favActionShort: '收藏', favPromptSaved: '已收藏提示词',
    favPromptApplied: '已填入提示词', favRefApplied: '已加入参考图', favSaveFailed: '收藏失败，请重试',
    generate: '文生图', edit: '图生图', reference: '参考图', optional: '选填', upload: '点击或拖拽图片到此处',
    uploadHint: '支持 JPG / PNG / WebP / GIF，最大 10MB（最多 5 张）', prompt: '提示词 Prompt', clear: '清空', promptPlaceholder: '描述主体、构图、风格、光线与需要出现的文字…（支持 Ctrl+Enter 快捷生成）',
    provider: 'Provider', showAllProviders: '显示全部服务商', model: 'Model', ratio: '比例', quality: '清晰度', subscriptionParameterHint: '所选比例会自动补充到生成提示词中；实际尺寸和清晰度仍由 ChatGPT 决定，请以生成结果为准。', subscriptionRatioMismatch: 'ChatGPT 订阅未按所选比例出图，请查看实际尺寸。', start: '开始生成', generating: '正在生成…', cancelGenerate: '取消生成',
    gif: '自定义 GIF 动图', frames: '帧数（2–16）', duration: '每帧时长（20–2000 毫秒）', channelDefault: '渠道默认',
    invalidGif: '请输入 2–16 的整数帧数和 20–2000 毫秒的帧时长（10 毫秒一档），也可以留空。', gifReference: '生成动图只能使用一张参考图，请移除多余图片。', gifStill: '渠道返回了一张静态图，已保留结果。',
    count: '生成数量', countUnit: '{n} 张', partialSuccess: '已生成 {success} 张图片，{failed} 张失败', generatingCount: '正在生成（共 {count} 张）…',
    batchResult: '本次生成（共 {count} 张）',
    singleModel: '单模型', compareModels: '多模型对比', compareHint: '相同提示词，同时交给多个模型', compareSelect: '选择模型', compareSelected: '已选 {count} 个模型',
    compareNeedTwo: '请至少选择两个已配置模型', compareParameterHint: '不支持所选参数的模型会自动使用默认值', compareAdjusted: '已适配', comparePartial: '{success} 个模型生成成功，{failed} 个失败',
    comparing: '正在对比（共 {count} 个模型）…', compareStart: '开始对比',
    generatingElapsed: '已等待 {seconds} 秒', generatingHint: '生成通常需要 10–30 秒，请耐心等待',
    saveToGallery: '保存', saveSelected: '保存({count})', savedToGallery: '已保存到画廊', savedSelected: '已保存 {count} 张图片', inGallery: '已保存', needSelectResult: '请先勾选要保存的图片',
    retry: '重新加载', configLoadFailed: '工作台配置加载失败，请检查服务后重试。',
    noProvider: '请先在设置中配置至少一个云端图像 Provider 的 API Key。', selectConfigured: '该 Provider 尚未配置，请先到设置中配置 API Key。',
    needPrompt: '请输入提示词', needReference: '请先添加至少一张参考图', result: '本次结果', continueEdit: '继续编辑（垫图）', regenerate: '再次生成',
    copy: '复制', copied: '已复制到剪贴板', copyFailed: '复制失败', download: '下载', remove: '删除', fit: '适应窗口', infiniteCanvas: '无限画布', canvasLoading: '正在加载画布…', loading: '正在读取图片…', generationFailed: '生成失败', gatewayTimeout: '请求被反向代理中断（超时）：请重试；反复出现需调大代理超时或换直连网络', requestFailed: '请求失败（HTTP {status}）',
    selectHistory: '从左侧选择一张图片，或在右侧开始新的生成。', created: '生成时间', elapsed: '耗时', dimensions: '尺寸', output: '输出参数',
    closeReference: '移除参考图', uploadInvalid: '请选择有效的图片文件（最大 10MB）', uploadUnreadable: '部分图片读取失败，请重新选择后再试', imageLoadFailed: '图片读取失败',
    fullscreen: '大图全屏', close: '关闭', copyPpt: '复制 Prompt', copiedPrompt: '已复制 Prompt', copiedImage: '已复制图片',
    favorite: '收藏', favorited: '已收藏', favoriteAdded: '已添加到收藏', favoriteRemoved: '已取消收藏', gallerySaveFailed: '保存到图库失败，请重试',
    loadMore: '加载更多 ({n})', deleteModalTitle: '从图库删除', deleteModalDesc: '确定从图库中删除这张图片吗？（原聊天记录不会受影响）',
    deleteWorkspaceFilesLabel: '同时删除工作区本地文件', confirm: '确定删除', cancel: '取消', deletedToast: '已从图库删除',
    referencesCount: '参考图 ({current}/{max})', addMoreRef: '+ 添加', maxReferencesExceeded: '最多支持添加 {max} 张参考图',
    newGeneration: '新建生成', new: '新建',
    configuredCount: 'API 已配置 · {count}', unconfiguredStatus: 'API 未配置', providerStatus: '云端提供商与模型状态',
    configuredSplit: 'API {api} · 订阅 {sub}', subSignedIn: '已登录', subSignedOut: '未登录',
    expandSidebar: '展开最近生成', slimRail: '收窄为缩略图条', expandRail: '展开最近生成栏',
    collapseGenerate: '折叠生成面板', expandGenerate: '展开生成面板', generatePanel: '生成面板',
    findInspiration: '找灵感',
    infiniteCanvasHint: '无限画布与侧边栏会话联动，才是完整功能。打开 DSH 右侧边栏的「图像工作台」即可解锁。',
    clearCanvas: '清空画布', clearCanvasDescription: '将永久清空所有画布页面的内容、图片资产和撤销历史。画廊已保存的卡片及原图不受影响，此操作无法撤销。', canvasCleared: '画布已清空，画廊不受影响',
  },
  en: {
    title: 'Cloud Image Studio', configured: 'API configured', unconfigured: 'Not configured', recent: 'Recent generations', empty: 'No generated images yet',
    railTabRecent: 'Latest', railTabFavorites: 'Favorites', favImages: 'Favorite images', favPrompts: 'Favorite prompts',
    favNewFolder: 'New folder', favFolderPlaceholder: 'Folder name', favCreate: 'Create', favCancel: 'Cancel',
    favMoveTo: 'Move to folder', favNoFolder: 'Unfiled', favMove: 'Move', favDeleteFolder: 'Delete folder',
    favEditPrompt: 'Edit prompt', favUse: 'Use', favSave: 'Save', favEditPromptPlaceholder: 'Prompt text…', favFolder: 'Folder',
    favEmptyImages: 'Click Favorite on an image; favorited images appear here', favEmptyPrompts: 'Click ☆ Save beside the prompt box',
    favoritePrompt: 'Save prompt', favActionShort: 'Save', favPromptSaved: 'Prompt saved',
    favPromptApplied: 'Prompt applied', favRefApplied: 'Reference added', favSaveFailed: 'Could not save; please retry',
    generate: 'Text to image', edit: 'Image to image', reference: 'Reference image', optional: 'optional', upload: 'Click or drop images here',
    uploadHint: 'JPG / PNG / WebP / GIF, up to 10MB (max 5)', prompt: 'Prompt', clear: 'Clear', promptPlaceholder: 'Describe the subject, composition, style, lighting, and exact text… (Ctrl+Enter to generate)',
    provider: 'Provider', showAllProviders: 'Show all providers', model: 'Model', ratio: 'Aspect ratio', quality: 'Quality', subscriptionParameterHint: 'The selected aspect ratio is automatically added to the generation prompt. ChatGPT still determines the final dimensions and quality; check the generated result.', subscriptionRatioMismatch: 'ChatGPT subscription returned a different aspect ratio. Check the actual dimensions.', start: 'Generate', generating: 'Generating…', cancelGenerate: 'Cancel',
    gif: 'Customize animated GIF', frames: 'Frames (2–16)', duration: 'Frame duration (20–2000 ms)', channelDefault: 'Channel default',
    invalidGif: 'Enter 2–16 whole frames and 20–2000 ms in 10 ms steps, or leave the fields blank.', gifReference: 'Remove extra references to use a single image for GIF editing.', gifStill: 'The channel returned a still image. The result has been kept.',
    count: 'Number of images', countUnit: '{n}', partialSuccess: 'Generated {success} images, {failed} failed', generatingCount: 'Generating ({count} images)…',
    batchResult: 'Generated {count} images',
    singleModel: 'Single model', compareModels: 'Compare models', compareHint: 'Send the same prompt to multiple models', compareSelect: 'Choose models', compareSelected: '{count} models selected',
    compareNeedTwo: 'Select at least two configured models', compareParameterHint: 'Unsupported settings use each model’s default', compareAdjusted: 'Adjusted', comparePartial: '{success} models succeeded, {failed} failed',
    comparing: 'Comparing {count} models…', compareStart: 'Compare models',
    generatingElapsed: '{seconds}s elapsed', generatingHint: 'Generation usually takes 10–30 seconds',
    saveToGallery: 'Save to Gallery', saveSelected: 'Save selected ({count})', savedToGallery: 'Saved to Gallery', savedSelected: 'Saved {count} images', inGallery: 'In Gallery', needSelectResult: 'Select images to save first',
    retry: 'Retry', configLoadFailed: 'Failed to load studio configuration.',
    noProvider: 'Configure an API key for at least one cloud image provider in Settings.', selectConfigured: 'This provider is not configured. Add its API key in Settings first.',
    needPrompt: 'Enter a prompt', needReference: 'Add at least one reference image first', result: 'Current result', continueEdit: 'Continue editing', regenerate: 'Generate again',
    copy: 'Copy', copied: 'Copied to clipboard', copyFailed: 'Copy failed', download: 'Download', remove: 'Delete', fit: 'Fit', infiniteCanvas: 'Infinite canvas', canvasLoading: 'Loading canvas…', loading: 'Loading image…', generationFailed: 'Generation failed', gatewayTimeout: 'The reverse proxy cut the request (timeout): retry; if it repeats, raise the proxy timeout or use a direct network.', requestFailed: 'Request failed (HTTP {status})',
    selectHistory: 'Select an image on the left, or start a new generation on the right.', created: 'Created', elapsed: 'Elapsed', dimensions: 'Dimensions', output: 'Output',
    closeReference: 'Remove reference', uploadInvalid: 'Choose a valid image file up to 10MB.', uploadUnreadable: 'Some images could not be read; pick them again.', imageLoadFailed: 'Could not load image',
    fullscreen: 'Fullscreen', close: 'Close', copyPpt: 'Copy Prompt', copiedPrompt: 'Prompt copied', copiedImage: 'Image copied',
    favorite: 'Favorite', favorited: 'Favorited', favoriteAdded: 'Added to favorites', favoriteRemoved: 'Removed from favorites', gallerySaveFailed: 'Failed to save to the gallery, please retry',
    loadMore: 'Load more ({n})', deleteModalTitle: 'Delete from gallery', deleteModalDesc: 'Remove this image from the local gallery? (Chat history remains unaffected)',
    deleteWorkspaceFilesLabel: 'Also delete local workspace files', confirm: 'Delete', cancel: 'Cancel', deletedToast: 'Deleted from gallery',
    referencesCount: 'References ({current}/{max})', addMoreRef: '+ Add', maxReferencesExceeded: 'Up to {max} reference images allowed',
    newGeneration: 'New generation', new: 'New',
    configuredCount: 'API configured · {count}', unconfiguredStatus: 'Not configured', providerStatus: 'Provider & Model Status',
    configuredSplit: 'API {api} · Sub {sub}', subSignedIn: 'Signed in', subSignedOut: 'Signed out',
    expandSidebar: 'Expand recent list', slimRail: 'Slim thumbnail strip', expandRail: 'Expand recent list',
    collapseGenerate: 'Collapse generate panel', expandGenerate: 'Expand generate panel', generatePanel: 'Generate',
    findInspiration: 'Find inspiration',
    infiniteCanvasHint: 'The infinite canvas is at its best when linked with the sidebar conversation. Open Image Studio from the DSH right sidebar to unlock the full experience.',
    clearCanvas: 'Clear canvas', clearCanvasDescription: 'Permanently clear all canvas pages, image assets, and undo history. Saved gallery cards and original images are unaffected. This cannot be undone.', canvasCleared: 'Canvas cleared. Gallery unchanged.',
  },
} as const

export type StudioCopyKey = keyof typeof STUDIO_BASE.zh
export type StudioT = (key: StudioCopyKey, params?: Record<string, string>) => string

export const STUDIO_COPY: LocaleDictionary<StudioCopyKey> = {
  ...STUDIO_BASE,
  fr: studioFr,
  ru: studioRu,
}

export function studioT(lang: UiLanguage): StudioT {
  return (key, params) => lookupLocaleText(STUDIO_COPY, lang, key, params)
}

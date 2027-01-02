// Shared generation adapters for pre-workbench CLI channels.
export { generateOpenAICompatibleImage, editOpenAICompatibleImage, modelScopeEditOutput, rasterOnly, supportsModelScopeEditSize } from '../../src/openai-compatible.js'
export { generateGoogleImage, editGoogleImage } from '../../src/google.js'
export { generateDashScopeImage, editDashScopeImage } from '../../src/dashscope.js'
export { editSeedreamImage } from '../../src/seedream.js'
export { generateComfyUIImage, editComfyUIImage } from '../../src/comfyui.js'
export { comfyUIRequestedSize, validateComfyUIWorkflowJson, inspectVideoWorkflow } from '../../src/comfyui-workflow.js'
export { detectImageMediaType } from '../../src/reference-image.js'
export { validateCustomImageProtocol, customImageProtocolSupportsEditing } from '../../src/custom-image-protocol.js'
export { validateCustomVideoProtocol } from '../../src/custom-video-protocol.js'
export { redactSecrets } from '../../src/redact.js'
export {
  assertSecureVideoEndpoint, customVideoApi, openaiVideoApi, MAX_VIDEO_BYTES,
  type VideoApi, type VideoImage, type VideoRequest, type VideoState,
} from '../../src/video-api.js'
export { seedanceApi } from '../../src/video-seedance.js'
export { wanApi } from '../../src/video-wan.js'
export { klingApi } from '../../src/video-kling.js'
export { comfyVideoApi } from '../../src/video-comfyui.js'
export { omniApi } from '../../src/video-omni.js'
export { videoCapability, checkVideoDuration, frameProblem } from '../../src/video-capabilities.js'
export { videoInfo, parameterWarnings } from '../../src/video-mp4.js'
export {
  VIDEO_PROVIDERS, DEFAULT_BASE_URLS, DEFAULT_MODELS, DEFAULT_KLING_BASE_URL,
  SUBSCRIPTION_PROVIDERS, DEFAULT_SUBSCRIPTION_MODELS, type SubscriptionProvider,
} from '../../src/shared.js'
export { SubscriptionManager, vendorOf, generateSubscriptionImage, subscriptionToolParameters } from '../../src/subscription.js'
export { googleModelsEndpoint } from '../../src/google.js'
export { readBoundedText } from '../../src/seedream.js'
export {
  BAOYU_DEFAULT_SELECTION, BAOYU_TYPES, BAOYU_PALETTES, BAOYU_RENDERINGS,
  BAOYU_TEXT_LEVELS, BAOYU_MOODS, composeBaoyuPrompt,
} from '../../src/baoyu-compose.js'

// The bundled prompt snapshots are large. Load them only when needed.
export const inspiration = () => import('../../src/inspiration.js')

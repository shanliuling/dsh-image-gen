/**
 * 纯函数几何工具：处理独立于 AI 工作流 `edges` 的标注箭头节点（`arrow`）。
 * 采用“包围盒归一化 + 节点局部起止点”方案，这样 React Flow 拖动/选中/缩放
 * 与普通节点一致，同时不会与带有语义端口的数据流连线产生心智混淆。
 */

/** 创建新标注箭头时的最小世界坐标长度（过短点击视为误触）。 */
export const ARROW_MIN_LENGTH = 12

export interface ArrowEndpoints {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface NormalizedArrowBox {
  x: number
  y: number
  width: number
  height: number
  startX: number
  startY: number
  endX: number
  endY: number
}

export interface ArrowHeadGeometry {
  shaftEndX: number
  shaftEndY: number
  tipX: number
  tipY: number
  leftX: number
  leftY: number
  rightX: number
  rightY: number
}

/**
 * 将世界坐标起止点归一化为节点包围盒和局部坐标。
 * 保留足够内边距，确保水平/垂直箭头及三角形箭头尖端不会被裁剪。
 */
export function normalizeArrowPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
): NormalizedArrowBox {
  const pad = Math.max(16, Math.ceil(strokeWidth * 4))
  const x = Math.round(Math.min(x1, x2) - pad)
  const y = Math.round(Math.min(y1, y2) - pad)
  const maxX = Math.max(x1, x2) + pad
  const maxY = Math.max(y1, y2) + pad
  const width = Math.max(32, Math.round(maxX - x))
  const height = Math.max(32, Math.round(maxY - y))
  return {
    x,
    y,
    width,
    height,
    startX: x1 - x,
    startY: y1 - y,
    endX: x2 - x,
    endY: y2 - y,
  }
}

/** 将箭头节点局部起止点还原为世界坐标。 */
export function arrowWorldEndpoints(node: {
  position: { x: number; y: number }
  data: { startX: number; startY: number; endX: number; endY: number }
}): ArrowEndpoints {
  return {
    x1: node.position.x + node.data.startX,
    y1: node.position.y + node.data.startY,
    x2: node.position.x + node.data.endX,
    y2: node.position.y + node.data.endY,
  }
}

/**
 * 计算箭杆终点与实心三角箭头顶点。
 * 箭杆略微回缩到三角底边内侧，避免粗圆头描边从尖端溢出。
 */
export function arrowHeadGeometry(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  strokeWidth: number,
): ArrowHeadGeometry | null {
  const dx = endX - startX
  const dy = endY - startY
  const len = Math.hypot(dx, dy)
  if (len < 0.001) return null
  const ux = dx / len
  const uy = dy / len
  const headLength = Math.min(Math.max(12, strokeWidth * 4.2), len * 0.45)
  const headHalfWidth = headLength * 0.48
  const baseX = endX - ux * headLength
  const baseY = endY - uy * headLength
  return {
    shaftEndX: endX - ux * (headLength * 0.72),
    shaftEndY: endY - uy * (headLength * 0.72),
    tipX: endX,
    tipY: endY,
    leftX: baseX - uy * headHalfWidth,
    leftY: baseY + ux * headHalfWidth,
    rightX: baseX + uy * headHalfWidth,
    rightY: baseY - ux * headHalfWidth,
  }
}

/** 判断世界坐标点是否命中箭头线段附近（供橡皮擦精确擦除，避免误删对角空白区）。 */
export function pointHitsArrowNode(
  wx: number,
  wy: number,
  node: {
    position: { x: number; y: number }
    data: { startX: number; startY: number; endX: number; endY: number; strokeWidth: number }
  },
  tolerance = 12,
): boolean {
  const { x1, y1, x2, y2 } = arrowWorldEndpoints(node)
  const dx = x2 - x1
  const dy = y2 - y1
  const lenSq = dx * dx + dy * dy
  const hitRadius = Math.max(tolerance, node.data.strokeWidth * 2 + 6)
  if (lenSq < 0.0001) {
    return Math.hypot(wx - x1, wy - y1) <= hitRadius
  }
  const t = Math.max(0, Math.min(1, ((wx - x1) * dx + (wy - y1) * dy) / lenSq))
  const projX = x1 + t * dx
  const projY = y1 + t * dy
  return Math.hypot(wx - projX, wy - projY) <= hitRadius
}

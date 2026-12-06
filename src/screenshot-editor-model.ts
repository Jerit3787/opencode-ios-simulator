export type EditorPoint = { x: number; y: number }

export type EditorRect = {
  x: number
  y: number
  width: number
  height: number
}

export type EditorStroke = {
  color: string
  width: number
  points: EditorPoint[]
}

export type CanvasBounds = {
  left: number
  top: number
  width: number
  height: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function clampPoint(
  point: EditorPoint,
  imageWidth: number,
  imageHeight: number,
): EditorPoint {
  return {
    x: clamp(point.x, 0, imageWidth),
    y: clamp(point.y, 0, imageHeight),
  }
}

export function imagePoint(
  clientX: number,
  clientY: number,
  bounds: CanvasBounds,
  imageWidth: number,
  imageHeight: number,
): EditorPoint {
  if (bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 }
  return clampPoint(
    {
      x: ((clientX - bounds.left) / bounds.width) * imageWidth,
      y: ((clientY - bounds.top) / bounds.height) * imageHeight,
    },
    imageWidth,
    imageHeight,
  )
}

export function normalizeCrop(
  start: EditorPoint,
  end: EditorPoint,
  imageWidth: number,
  imageHeight: number,
  minimum = 8,
): EditorRect | undefined {
  if (imageWidth <= 0 || imageHeight <= 0) return undefined
  const left = clamp(Math.min(start.x, end.x), 0, imageWidth)
  const right = clamp(Math.max(start.x, end.x), 0, imageWidth)
  const top = clamp(Math.min(start.y, end.y), 0, imageHeight)
  const bottom = clamp(Math.max(start.y, end.y), 0, imageHeight)
  const rect = {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  }
  if (rect.width < minimum || rect.height < minimum) return undefined
  return rect
}

export function penWidth(imageWidth: number): number {
  return clamp(Math.round(imageWidth / 180), 3, 12)
}

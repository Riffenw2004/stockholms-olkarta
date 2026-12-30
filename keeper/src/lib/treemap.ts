export interface Box { x: number; y: number; w: number; h: number }

/** Splits a w by h area into boxes sized by value, kept as square as possible. Values must be positive and sorted, largest first. */
export function treemap(values: number[], w: number, h: number): Box[] {
  const total = values.reduce((a, b) => a + b, 0)
  if (!total) return []
  const areas = values.map((v) => (v / total) * w * h)
  const boxes: Box[] = []
  let free: Box = { x: 0, y: 0, w, h }
  const worst = (row: number[], side: number) => {
    const sum = row.reduce((a, b) => a + b, 0)
    return Math.max(...row.map((a) => Math.max((side * side * a) / (sum * sum), (sum * sum) / (side * side * a))))
  }
  for (let i = 0; i < areas.length; ) {
    const side = Math.min(free.w, free.h)
    const row = [areas[i++]]
    while (i < areas.length && worst([...row, areas[i]], side) <= worst(row, side)) row.push(areas[i++])
    const depth = row.reduce((a, b) => a + b, 0) / side
    let at = 0
    for (const area of row) {
      const length = area / depth
      boxes.push(free.w >= free.h ? { x: free.x, y: free.y + at, w: depth, h: length } : { x: free.x + at, y: free.y, w: length, h: depth })
      at += length
    }
    free = free.w >= free.h ? { ...free, x: free.x + depth, w: free.w - depth } : { ...free, y: free.y + depth, h: free.h - depth }
  }
  return boxes
}

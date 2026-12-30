import { expect, test } from 'vitest'
import { treemap } from './treemap.ts'

test('boxes fill the area in proportion and stay inside it', () => {
  const values = [449, 149, 129, 99, 39]
  const boxes = treemap(values, 160, 100)
  boxes.forEach((b, i) => {
    expect(b.w * b.h).toBeCloseTo((values[i] / 865) * 16000, 5)
    expect(b.x + b.w).toBeLessThanOrEqual(160.0001)
    expect(b.y + b.h).toBeLessThanOrEqual(100.0001)
  })
  expect(treemap([], 160, 100)).toEqual([])
})

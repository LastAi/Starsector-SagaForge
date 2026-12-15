/**
 * #97 the clock: how an image or hand layer turns, scales and lies on a surface. A port of SagaLib's
 * core/Pose (the same cases in test/pose.test.ts and SagaLib's PoseTests): origins, turn and grow from
 * memory, the way a turn goes, a dial hand's angle and the plane of a face seen at an angle.
 */
export const wrap180 = (d: number): number => {
  let x = d % 360
  if (x > 180) x -= 360
  if (x <= -180) x += 360
  return x
}

/** The angle to glide to from `from` to end at `to` (degrees counter-clockwise): the short way, always clockwise (it falls) or counter-clockwise. */
export function aim(from: number, to: number, way: string | undefined): number {
  // "exact": the angle as read, whole turns included (a minute hand spins once round for an hour)
  if (way === 'exact') return to
  let d = to - from
  if (way === 'clockwise') { d = ((d % 360) + 360) % 360; if (d > 0) d -= 360 }
  else if (way === 'counter') d = ((d % 360) + 360) % 360
  else d = wrap180(d)
  return from + d
}

/** A hand's turn in degrees counter-clockwise: value / max of the sweep from the start (dial degrees, clockwise from 12), less where the picture points. */
export function handTurn(value: number, max: number, start: number, sweep: number, points: number): number {
  let f = max > 0 && !Number.isNaN(value) ? value / max : 0
  if (Math.abs(sweep) < 360) f = Math.max(0, Math.min(1, f))
  return -(start + f * sweep - points)
}

/** The plane's matrix [a, b, c, d] (y down: x' = a·x + c·y, y' = b·x + d·y) from the face's up and right vectors; null when they make no surface. */
export function planeMatrix(up: [number, number], right: [number, number]): [number, number, number, number] | null {
  const len = Math.hypot(up[0], up[1])
  if (len < 1e-3) return null
  const a = right[0] / len, b = right[1] / len, c = -up[0] / len, d = -up[1] / len
  if (Math.abs(a * d - b * c) < 1e-3) return null
  return [a, b, c, d]
}

/**
 * The plane from three points the author clicks on the visual (its own pixels): the face's centre,
 * its 12 and its 3 o'clock. Rounded to tenths.
 */
export function planeFrom(centre: [number, number], twelve: [number, number], three: [number, number]): { up: [number, number]; right: [number, number] } {
  const r = (n: number) => Math.round(n * 10) / 10
  return { up: [r(twelve[0] - centre[0]), r(twelve[1] - centre[1])], right: [r(three[0] - centre[0]), r(three[1] - centre[1])] }
}

// The interface's zoom factors. Only numbers here, so the saved state and tests can use it without Electron.

/** The steps Zoom In and Zoom Out move through, as web browsers do. */
const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 3

/** The next step above or below a factor, or the end of the range. */
export function stepZoom(zoom: number, step: 1 | -1): number {
  const next = step === 1 ? STEPS.find((value) => value > zoom) : STEPS.findLast((value) => value < zoom)
  return next ?? (step === 1 ? MAX_ZOOM : MIN_ZOOM)
}

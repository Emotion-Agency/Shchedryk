import { clamp } from '~/lib/math'

export const thumbOf = (
  track: number,
  limit: number,
  progress: number,
  minSize: number
) => {
  if (limit <= 0 || track <= 0) return { size: 0, offset: 0 }

  const visibleShare = track / (track + limit)
  const size = clamp(track * visibleShare, Math.min(minSize, track), track)
  return { size, offset: clamp(progress) * (track - size) }
}

export const scrollAtPoint = (y: number, track: number, limit: number) =>
  track > 0 ? clamp(y / track) * limit : 0

export const scrollOfHeldThumb = (
  y: number,
  grab: number,
  track: number,
  size: number,
  limit: number
) => (track > size ? clamp((y - grab) / (track - size)) * limit : 0)

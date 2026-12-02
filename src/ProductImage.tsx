import { useEffect, useState, type CSSProperties, type ElementType, type ReactNode, type SyntheticEvent } from 'react'

// Product photos often come with their own background baked in (Unieuro and
// Comet use a light grey square). Shown inside our grey box that reads as a
// double background, so the box takes the photo's edge colour instead.

const proxied = (src: string) => `/api/img?u=${encodeURIComponent(src)}`

// Edge colour per image: a CSS colour, or null when the photo has a white or
// transparent background (the default box with multiply already handles those).
const edgeCache = new Map<string, string | null>()

function readEdgeColour(img: HTMLImageElement): string | null {
  const size = 40
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size) // throws if the image is cross-origin
  // Sample along all four edges, 1px in.
  const samples: number[][] = []
  for (let i = 1; i < size - 1; i += 3) {
    for (const [x, y] of [[i, 1], [i, size - 2], [1, i], [size - 2, i]]) {
      const o = (y * size + x) * 4
      samples.push([data[o], data[o + 1], data[o + 2], data[o + 3]])
    }
  }
  if (samples.some((p) => p[3] < 250)) return null // transparent background
  const avg = [0, 1, 2].map((c) => samples.reduce((s, p) => s + p[c], 0) / samples.length)
  // The edge must be one even colour (a backdrop, not the product touching the border)…
  const even = samples.filter((p) => [0, 1, 2].every((c) => Math.abs(p[c] - avg[c]) <= 6)).length
  if (even / samples.length < 0.9) return null
  // …and a light one that is not already white.
  const light = Math.min(...avg)
  if (light < 200 || light > 249) return null
  return `rgb(${avg.map(Math.round).join(' ')})`
}

/**
 * A box holding a product photo. `className` styles the box (keep its usual
 * grey background class: it applies whenever the photo has none of its own).
 */
export default function ImageBox({
  src,
  alt = '',
  as: Tag = 'div',
  className = '',
  imgClassName = 'max-h-full max-w-full object-contain',
  lazy = true,
  children,
  ...rest
}: {
  src?: string
  alt?: string
  as?: ElementType
  className?: string
  imgClassName?: string
  lazy?: boolean
  children?: ReactNode
  [prop: string]: unknown
}) {
  const [edge, setEdge] = useState<string | null | undefined>(() => (src ? edgeCache.get(src) : undefined))
  // The proxy failed (or redirected to a host without CORS): show the original plainly.
  const [direct, setDirect] = useState(false)
  useEffect(() => {
    setEdge(src ? edgeCache.get(src) : undefined)
    setDirect(false)
  }, [src])

  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    if (!src || direct || edgeCache.has(src)) return
    let colour: string | null = null
    try {
      colour = readEdgeColour(e.currentTarget)
    } catch {
      /* redirected to a host without CORS: keep the default box */
    }
    edgeCache.set(src, colour)
    setEdge(colour)
  }

  const boxStyle: CSSProperties | undefined = edge ? { backgroundColor: edge } : undefined
  // Multiply hides white backdrops on the grey box; with a matched colour it would darken the photo's own.
  const imgStyle: CSSProperties = { mixBlendMode: edge ? 'normal' : 'multiply' }

  return (
    <Tag className={className} style={boxStyle} {...rest}>
      {src && (
        <img
          key={direct ? 'direct' : 'proxied'}
          src={direct ? src : proxied(src)}
          alt={alt}
          crossOrigin={direct ? undefined : 'anonymous'}
          loading={lazy ? 'lazy' : undefined}
          onLoad={onLoad}
          onError={() => setDirect(true)}
          className={imgClassName}
          style={imgStyle}
        />
      )}
      {children}
    </Tag>
  )
}

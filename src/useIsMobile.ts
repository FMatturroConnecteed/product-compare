import { useSyncExternalStore } from 'react'

// Phone-sized viewport (below Tailwind's `sm` breakpoint). Only for things CSS
// can't switch, like an input placeholder; use `sm:` classes for layout.
const QUERY = '(max-width: 639px)'

function subscribe(onChange: () => void) {
  const mql = matchMedia(QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches)
}

import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

/**
 * Side panel on wide screens, bottom sheet on narrow ones. The sheet only moves with
 * transform, so opening it never resizes the map.
 */
export function Sheet({ resetKey, children }: { resetKey: string | number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const sheet = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; moved: number } | null>(null)

  // Layout effect: must run before a deep-linked row scrolls itself into view.
  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [resetKey])

  const onPointerDown = (e: PointerEvent) => {
    drag.current = { y: e.clientY, moved: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return
    drag.current.moved = e.clientY - drag.current.y
    sheet.current!.style.setProperty('--drag', `${drag.current.moved}px`)
    sheet.current!.dataset.dragging = ''
  }
  const settle = () => {
    const moved = drag.current?.moved ?? 0
    sheet.current!.style.removeProperty('--drag')
    delete sheet.current!.dataset.dragging
    if (Math.abs(moved) > 40) setOpen(moved < 0)
  }

  return (
    <aside className="sheet" data-open={open || undefined} ref={sheet} aria-label="ผลเลือกตั้ง">
      <button
        type="button"
        className="sheet-handle"
        aria-expanded={open}
        aria-label={open ? 'ย่อแผงผล' : 'ขยายแผงผล'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={settle}
        onPointerCancel={settle}
        onClick={() => {
          // A drag also ends in a click; only a plain press toggles.
          if (Math.abs(drag.current?.moved ?? 0) < 6) setOpen((o) => !o)
          drag.current = null
        }}
      />
      <div className="sheet-body" ref={body}>
        {children}
      </div>
    </aside>
  )
}

import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { rotateCamera } from '../scenes/projection'
import type { Camera } from '../scenes/projection'

export function useOrbitDrag(camera: Camera, onCamera: (camera: Camera) => void) {
  const drag = useRef<{ pointer: number; x: number; y: number; width: number; height: number; camera: Camera } | null>(null)
  const [dragging, setDragging] = useState(false)
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null; setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return {
    dragging,
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || drag.current) return
      const rect = event.currentTarget.getBoundingClientRect()
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width, height: rect.height, camera }
      setDragging(true)
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const current = drag.current
      if (current?.pointer !== event.pointerId) return
      onCamera(rotateCamera(current.camera, (event.clientX - current.x) / current.width, (event.clientY - current.y) / current.height))
    },
    onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish,
  }
}

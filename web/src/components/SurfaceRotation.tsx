import { useUi } from '../content/i18n'
import { useOrbitDrag } from '../hooks/useOrbitDrag'
import type { Camera } from '../scenes/projection'

export function SurfaceRotation({ camera, onCamera }: { camera: Camera; onCamera: (camera: Camera) => void }) {
  const ui = useUi()
  const { dragging, ...events } = useOrbitDrag(camera, onCamera)
  return <div className={`surface-rotation${dragging ? ' is-dragging' : ''}`} aria-label={ui.rotateField} {...events} />
}

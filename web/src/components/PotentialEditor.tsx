import { useOrbitDrag } from '../hooks/useOrbitDrag'
import { defaultCamera } from '../scenes/projection'
import type { Camera } from '../scenes/projection'
import { useRef } from 'react'
import type { PointerEvent } from 'react'
import { floorPosition, paintPotential } from '../scenes/potentialBrush'
import type { Point } from '../scenes/types'
import { useCopy, useUi } from '../content/i18n'
import { Icon } from './Icon'

type Tool = 'draw' | 'eraser' | 'rotate'
interface Props {
  camera?: Camera
  onCamera?: (camera: Camera) => void
  potential: Float32Array
  tool: Tool
  onTool: (tool: Tool) => void
  onChange: (field: Float32Array) => void
  onStart: () => void
  onEnd: () => void
}

export function PotentialEditor({ potential, camera = defaultCamera, onCamera = () => {}, tool, onTool, onChange, onStart, onEnd }: Props) {
  const en = useCopy(), ui = useUi()
  const stroke = useRef<{ pointer: number; last: Point; field: Float32Array; erase: boolean } | null>(null)
  const orbit = useOrbitDrag(camera, onCamera)
  const position = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return floorPosition(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, camera)
  }
  const inside = ([x, y]: Point) => x >= -6 && x <= 6 && y >= -4 && y <= 4
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    orbit.onPointerUp(event)
    if (stroke.current?.pointer !== event.pointerId) return
    stroke.current = null; onEnd()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return <>
    <div className={`potential-editor${tool === 'eraser' ? ' is-erasing' : tool === 'rotate' ? ' is-rotating' : ''}${orbit.dragging ? ' is-dragging' : ''}`} aria-label={ui.drawingPlane} onPointerDown={event => {
      if (tool === 'rotate') { orbit.onPointerDown(event); return }
      if (event.button !== 0 || stroke.current) return
      const point = position(event)
      if (!inside(point)) return
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
      onStart()
      const field = paintPotential(potential, point, point, tool === 'eraser')
      stroke.current = { pointer: event.pointerId, last: point, field, erase: tool === 'eraser' }
      onChange(field)
    }} onPointerMove={event => {
      orbit.onPointerMove(event)
      const current = stroke.current
      if (!current || current.pointer !== event.pointerId) return
      const point = position(event)
      current.field = paintPotential(current.field, current.last, point, current.erase)
      current.last = point; onChange(current.field)
    }} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
    <p className="potential-hint">{tool === 'rotate' ? en.rotateHint : en.potentialHint}</p>
    <div className="potential-tools glass-surface segmented" aria-label={ui.tools}>
      {(['draw', 'eraser', 'rotate'] as const).map(value => <button key={value} aria-pressed={tool === value} onClick={() => onTool(value)}><Icon name={value} />{en[value]}</button>)}
    </div>
  </>
}

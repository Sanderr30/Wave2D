import type { Camera } from './projection'
import { useRef } from 'react'
import { usePixiStage } from '../hooks/usePixiStage'
import { useCopy } from '../content/i18n'
import type { SceneIndex } from '../content/en'

export interface StageProps {
  scene: SceneIndex
  running: boolean
  reset: number
  density: boolean
  camera?: Camera
  endTime?: number
  slitWidth: number
  potential?: Float32Array
  editing?: boolean
  samples: number[]
  onTime: (time: number) => void
  onComplete: () => void
}

export function Stage(props: StageProps) {
  const en = useCopy()
  const host = useRef<HTMLDivElement>(null)
  const status = usePixiStage(host, props)
  return <div className="stage" ref={host} role="img" aria-label={en.scenes[props.scene].accessible}>
    {status !== 'ready' && <p className="stage-status" role="status">{status === 'error' ? en.error : status === 'simulation-error' ? en.simulationError : en.preparing}</p>}
  </div>
}

import { useEffect, useState } from 'react'
import { useCopy } from '../content/i18n'
import { normalizeEndTime } from '../physics/simulationLimit'
import { config } from '../physics/doubleSlit'
import { Icon } from './Icon'

interface Props { endTime: number; onEndTime: (time: number) => void; onResetView: () => void }
export function SimulationControls({ endTime, onEndTime, onResetView }: Props) {
  const en = useCopy()
  const [draft, setDraft] = useState(String(endTime))
  useEffect(() => setDraft(String(endTime)), [endTime])
  const commit = () => {
    const value = Number(draft)
    if (Number.isFinite(value) && value > 0) {
      const next = normalizeEndTime(value)
      setDraft(String(next)); onEndTime(next)
    }
    else setDraft(String(endTime))
  }
  return <div className="simulation-controls glass-surface">
    <label htmlFor="simulation-end-time">{en.endTime}</label>
    <input id="simulation-end-time" type="number" min={config.dt} step={config.dt} value={draft} aria-label={en.endTime} title={en.dimensionlessUnits} onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => {
      if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
      if (event.key === 'Escape') { event.preventDefault(); setDraft(String(endTime)) }
    }} />
    <button className="icon-button" aria-label={en.resetView} title={en.resetView} onClick={onResetView}><Icon name="rotate" /></button>
  </div>
}

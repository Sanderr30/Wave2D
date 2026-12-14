import { useCopy } from '../content/i18n'
import { slitWidthRange } from '../physics/doubleSlit'

export function SlitControls({ width, onWidth }: { width: number; onWidth: (width: number) => void }) {
  const en = useCopy()
  return <div className="slit-controls glass-surface">
    <div className="slit-control-row">
      <label htmlFor="slit-width">{en.slitWidth}</label>
      <input id="slit-width" type="range" min={slitWidthRange.min} max={slitWidthRange.max} step={slitWidthRange.step} value={width} onChange={event => onWidth(Number(event.target.value))} aria-describedby="slit-width-hint" aria-valuetext={`${width.toFixed(2)} ${en.dimensionlessUnits}`} />
      <output htmlFor="slit-width">{width.toFixed(2)}</output>
    </div>
    <span id="slit-width-hint">{en.slitWidthHint}</span>
  </div>
}

import { useCopy } from '../content/i18n'

export function ProbabilityControls({ density, onDensity, onSample }: { density: boolean; onDensity: (value: boolean) => void; onSample: () => void }) {
  const en = useCopy()
  return <div className="probability-controls glass-surface">
    <div className="segmented" role="group" aria-label={en.showComponents}>
      <button onClick={() => onDensity(false)} aria-pressed={!density}>{en.wave}</button>
      <button onClick={() => onDensity(true)} aria-pressed={density}>{en.density}</button>
    </div>
    {density && <button className="sample-button" onClick={onSample}>{en.measure}</button>}
  </div>
}

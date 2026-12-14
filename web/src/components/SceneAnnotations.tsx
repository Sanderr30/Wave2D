import { useCopy } from '../content/i18n'
import type { SceneIndex } from '../content/en'

function Equation() {
  const en = useCopy()
  return <div className="schrodinger-equation" role="img" aria-label={en.equationLabel}>
    <span>iℏ</span><span className="fraction"><span>∂ψ</span><span>∂t</span></span>
    <span className="equals">=</span><span>−</span><span className="fraction"><span>ℏ²</span><span>2m</span></span>
    <span className="fraction"><span>∂²ψ</span><span>∂x²</span></span><span>+ Vψ</span>
  </div>
}

export function SceneAnnotations({ scene, density }: { scene: SceneIndex; density: boolean }) {
  const en = useCopy()
  return <>
    <div className="scene-annotations">
      <p className="scene-kicker"><span>{String(scene + 1).padStart(2, '0')}</span> {en.scenes[scene].kicker}</p>
      <h1 key={scene}>{en.scenes[scene].title}</h1>
      <div className="state-equation">{scene >= 5 ? en.densityFormula : scene === 2 && !density ? en.waveToDensity : en.scenes[scene].subtitle}</div>
      {scene === 3 && <Equation />}
    </div>
    {(scene === 1 || scene === 2 || scene === 3) && <div className="visual-caption">
      {scene === 1 ? en.independentOutcomes : scene === 2 && density ? <><span className="legend-bin" />{en.measuredDistribution}<span className="legend-key cyan" />{en.predictedDensity}</> : <><span className="legend-key blue" />{en.real}<span className="legend-key cyan" />{en.imaginary}</>}
    </div>}
    {scene === 6 && <div className="visual-caption potential-legend">
      <span className="potential-legend-item"><span className="legend-bin potential" />{en.potentialLabel}</span>
      <span className="potential-legend-item"><span className="legend-key cyan" />{en.probabilityLabel}</span>
    </div>}
    {scene === 3 && <p className="evolution-hint">{en.evolutionHint}</p>}
  </>
}

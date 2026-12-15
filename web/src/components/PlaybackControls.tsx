import { useCopy } from '../content/i18n'
import type { SceneIndex } from '../content/en'
import { Icon } from './Icon'

interface Props { scene: SceneIndex; running: boolean; time: number; onPlay: () => void; onReset: () => void }

export function PlaybackControls({ scene, running, time, onPlay, onReset }: Props) {
  const en = useCopy()
  const playLabel = running ? en.pause : en.play
  const resetLabel = scene === 4 ? en.replay : en.reset
  return <div className="playback-controls glass-surface">
    <button className="icon-button" onClick={onPlay} aria-label={playLabel} title={playLabel}><Icon name={running ? 'pause' : 'play'} /></button>
    <button className="icon-button" onClick={onReset} aria-label={resetLabel} title={resetLabel}><Icon name="reset" /></button>
    {(scene === 3 || scene >= 5) && <span className="time-readout"><i>{en.time}</i> = {time.toFixed(scene >= 5 ? 3 : 2)}</span>}
  </div>
}

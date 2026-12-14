import { useCopy, useUi } from '../content/i18n'
import { Icon } from './Icon'

export function TopBar({ fullscreen, onFullscreen, topic, badge }: { fullscreen: boolean; onFullscreen: () => void; topic?: string; badge?: string }) {
  const en = useCopy(), ui = useUi()
  return <div className="topbar-reveal">
    <header className="topbar">
      <span className="brand"><span className="brand-mark"><svg viewBox="0 0 36 24" aria-hidden="true"><path d="M1 12c5-20 11 20 17 0s12 20 17 0" /></svg></span>{en.brand}<span className="brand-divider" /><span className="brand-label">{ui.interactive}</span></span>
      <span className="course-title">{topic ?? en.topic}<span className="lecture-badge">{badge ?? ui.quantum}</span></span>
      <a className="library-link" href="#" aria-label={ui.chooseLecture}>{ui.lectures} <span aria-hidden="true">↗</span></a>
      <button className="icon-button" onClick={onFullscreen} aria-label={fullscreen ? en.exitFullscreen : en.fullscreen} title={fullscreen ? en.exitFullscreen : en.fullscreen}><Icon name="expand" /></button>
    </header>
  </div>
}

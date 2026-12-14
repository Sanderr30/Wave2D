import { useEffect, useRef, useState } from 'react'
import { useCopy, useUi } from '../content/i18n'
import { Icon } from './Icon'

export function SceneMenu({ scene, onSelect, scenes: suppliedScenes }: { scene: number; onSelect: (index: number) => void; scenes?: readonly { id: string; nav: string; title: string }[] }) {
  const en = useCopy(), ui = useUi()
  const scenes = suppliedScenes ?? en.scenes
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const keyboardOpen = useRef(false)
  const close = (restoreFocus = false) => { setOpen(false); if (restoreFocus) trigger.current?.focus() }

  useEffect(() => {
    if (!open) return
    if (keyboardOpen.current) items.current[scene]?.focus()
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open, scene])

  return <div className="scene-menu" ref={root} onKeyDown={event => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation(); keyboardOpen.current = true; setOpen(true)
      }
      return
    }
    event.stopPropagation()
    const index = items.current.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') { event.preventDefault(); close(true) }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      items.current[(index + delta + scenes.length) % scenes.length]?.focus()
    }
    if (event.key === 'Home') { event.preventDefault(); items.current[0]?.focus() }
    if (event.key === 'End') { event.preventDefault(); items.current[scenes.length - 1]?.focus() }
  }}>
    {open && <nav id="scene-options" className="scene-dropdown" aria-label={en.navigation}>
      {scenes.map((item, index) => <button ref={element => { items.current[index] = element }} key={item.id} onClick={() => { onSelect(index); close(true) }} aria-current={scene === index ? 'step' : undefined}>
        <span className="menu-number">{index + 1}</span>
        <span className="menu-copy"><span>{item.nav}</span><span>{item.title}</span></span>
        {scene === index && <Icon name="check" />}
      </button>)}
    </nav>}
    <button ref={trigger} className="menu-trigger" aria-label={en.navigation} aria-expanded={open} aria-controls={open ? 'scene-options' : undefined} title={en.navigation} onClick={event => { keyboardOpen.current = event.detail === 0; setOpen(value => !value) }}><Icon name="scenes" /><span>{ui.allScenes}</span><span className="scene-count">{String(scene + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')}</span></button>
  </div>
}

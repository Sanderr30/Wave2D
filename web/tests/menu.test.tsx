import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { SceneMenu } from '../src/components/SceneMenu'
import { usePresentation } from '../src/hooks/usePresentation'
import { SlitControls } from '../src/components/SlitControls'
import { createSceneTransition } from '../src/scenes/transitions'
import { SimulationControls } from '../src/components/SimulationControls'
import { defaultCamera, planeProjection } from '../src/scenes/projection'
import type { Camera } from '../src/scenes/projection'
import { PotentialEditor } from '../src/components/PotentialEditor'
import { config } from '../src/physics/doubleSlit'
import { gsap } from 'gsap'

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div><button id="outside">Outside</button></body></html>', { url: 'http://localhost' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, getComputedStyle: dom.window.getComputedStyle.bind(dom.window), Node: dom.window.Node, HTMLInputElement: dom.window.HTMLInputElement, HTMLSelectElement: dom.window.HTMLSelectElement, HTMLButtonElement: dom.window.HTMLButtonElement, IS_REACT_ACT_ENVIRONMENT: true })
dom.window.matchMedia = () => ({ matches: false }) as MediaQueryList
const { createRoot } = await import('react-dom/client')
const host = document.getElementById('root')!
const root = createRoot(host)
after(async () => { await act(async () => root.unmount()); gsap.ticker.sleep(); dom.window.close() })

async function click(element: Element) {
  await act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })))
}

test('menu survives a null-relatedTarget focus loss and every scene can be selected', async () => {
  const selected: number[] = []
  await act(async () => root.render(<SceneMenu scene={0} onSelect={index => selected.push(index)} />))
  for (let index = 0; index < 7; index++) {
    await click(host.querySelector('.menu-trigger')!)
    const menu = host.querySelector('nav')!
    assert.ok(menu, 'menu opened')
    const option = menu.querySelectorAll('button')[index]
    await act(async () => {
      option.focus()
      option.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    })
    assert.ok(host.querySelector('nav'), 'focus loss must not unmount an option before its click')
    await click(option)
    assert.equal(selected.at(-1), index)
    assert.equal(host.querySelector('nav'), null)
    assert.equal(host.querySelector('.menu-trigger')!.getAttribute('aria-expanded'), 'false')
  }
})

test('menu keyboard navigation, Escape, outside click, and tab-away focus work', async () => {
  await act(async () => root.render(<SceneMenu scene={2} onSelect={() => {}} />))
  const trigger = host.querySelector<HTMLButtonElement>('.menu-trigger')!
  await act(async () => {
    trigger.focus()
    trigger.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  let buttons = host.querySelectorAll('nav button')
  assert.equal(document.activeElement, buttons[2])
  await act(async () => buttons[2].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))
  assert.equal(document.activeElement, buttons[3])
  await act(async () => buttons[3].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true })))
  assert.equal(document.activeElement, buttons[6])
  await act(async () => buttons[3].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  assert.equal(document.activeElement, trigger)
  assert.equal(host.querySelector('nav'), null)
  await click(trigger)
  await act(async () => document.getElementById('outside')!.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })))
  assert.equal(host.querySelector('nav'), null)
  await click(trigger)
  buttons = host.querySelectorAll('nav button')
  await act(async () => { (buttons[0] as HTMLButtonElement).focus(); document.getElementById('outside')!.focus() })
  assert.equal(host.querySelector('nav'), null)
})

test('scene selection updates the real lecture state and bookmark URL', async () => {
  function LectureMenu() {
    const lecture = usePresentation()
    return <div data-scene={lecture.scene}><SceneMenu scene={lecture.scene} onSelect={lecture.navigate} /></div>
  }
  await act(async () => root.render(<LectureMenu />))
  for (const [index, id] of [[2, 'probability'], [5, 'double-slit'], [6, 'potential'], [0, 'classical']] as const) {
    await click(host.querySelector('.menu-trigger')!)
    const option = host.querySelectorAll('nav button')[index]
    await act(async () => {
      const changed = new Promise<void>(resolve => dom.window.addEventListener('hashchange', () => resolve(), { once: true }))
      option.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }))
      await changed
    })
    assert.equal(window.location.hash, `#${id}`)
    assert.equal(host.querySelector('[data-scene]')!.getAttribute('data-scene'), String(index))
  }
})

test('slit-width slider updates its controlled value through real input events', async () => {
  function ExperimentControls() {
    const lecture = usePresentation()
    return <SlitControls width={lecture.slitWidth} onWidth={lecture.changeSlitWidth} />
  }
  await act(async () => root.render(<ExperimentControls />))
  const input = host.querySelector<HTMLInputElement>('input[type="range"]')!
  assert.equal(input.value, '0.65')
  assert.equal(input.min, '0'); assert.equal(input.max, '1.15')
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, '1.15')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  assert.equal(host.querySelector('output')!.textContent, '1.15')
  assert.equal(input.getAttribute('aria-valuetext'), '1.15 dimensionless units')
})

test('blur transition commits between the two phases and clears its CSS afterwards', () => {
  const target = document.createElement('div')
  document.body.appendChild(target)
  let commits = 0
  const transition = createSceneTransition(target, 1, 2, false, () => commits++)!
  try {
    transition.pause().time(0.1, false)
    assert.equal(commits, 0)
    assert.match(target.style.filter, /blur/)
    transition.time(0.23, false)
    assert.equal(commits, 1)
    transition.progress(1, false)
    assert.equal(target.style.filter, '')
    assert.equal(target.style.opacity, '')
  } finally { transition.kill(); target.remove() }
})

test('5 → 6 and reduced motion commit immediately without a blur', () => {
  const target = document.createElement('div')
  let commits = 0
  target.style.filter = 'blur(9px)'; target.style.opacity = '0.15'
  assert.equal(createSceneTransition(target, 4, 5, false, () => commits++), null)
  assert.equal(commits, 1)
  assert.equal(target.style.filter, '')
  assert.equal(target.style.opacity, '')
  assert.equal(createSceneTransition(target, 1, 2, true, () => commits++), null)
  assert.equal(commits, 2)
})


test('potential editor paints and erases alongside its rotation tool, committing at pointer release', async () => {
  let field = new Float32Array(config.nx * config.ny)
  let starts = 0, ends = 0
  function Editor() {
    const [potential, setPotential] = React.useState<Float32Array>(field)
    const [tool, setTool] = React.useState<'draw' | 'eraser'>('draw')
    return <PotentialEditor potential={potential} tool={tool} onTool={setTool} onChange={next => { field = next; setPotential(next) }} onStart={() => starts++} onEnd={() => ends++} />
  }
  await act(async () => root.render(<Editor />))
  const plane = host.querySelector<HTMLDivElement>('.potential-editor')!
  plane.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800, toJSON: () => ({}) })
  let captured = false
  plane.setPointerCapture = () => { captured = true }
  plane.hasPointerCapture = () => captured
  plane.releasePointerCapture = () => { captured = false }
  async function pointer(type: string, x: number, y: number) {
    await act(async () => {
      const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      plane.dispatchEvent(event)
    })
  }
  await pointer('pointerdown', 500, 432)
  await pointer('pointermove', 600, 432)
  assert.equal(starts, 1); assert.equal(ends, 0)
  assert.equal(field[config.ny / 2 * config.nx + config.nx / 2], config.barrierHeight)
  await pointer('pointerup', 600, 432)
  assert.equal(ends, 1)
  const tools = host.querySelectorAll('.potential-tools button')
  assert.equal(tools.length, 3)
  await click(tools[1])
  assert.equal(tools[1].getAttribute('aria-pressed'), 'true')
  await pointer('pointerdown', 500, 432)
  await pointer('pointerup', 500, 432)
  assert.equal(field[config.ny / 2 * config.nx + config.nx / 2], 0)
  assert.equal(ends, 2)
})

test('rotation dragging preserves the potential and painting stays aligned after rotation', async () => {
  let camera: Camera = defaultCamera
  let field: Float32Array = new Float32Array(config.nx * config.ny)
  let starts = 0
  function Editor() {
    const [view, setView] = React.useState(defaultCamera)
    const [potential, setPotential] = React.useState<Float32Array>(field)
    const [tool, setTool] = React.useState<'draw' | 'eraser' | 'rotate'>('rotate')
    return <PotentialEditor potential={potential} camera={view} onCamera={next => { camera = next; setView(next) }} tool={tool} onTool={setTool} onChange={next => { field = next; setPotential(next) }} onStart={() => starts++} onEnd={() => {}} />
  }
  await act(async () => root.render(<Editor />))
  const plane = host.querySelector<HTMLDivElement>('.potential-editor')!
  plane.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800, toJSON: () => ({}) })
  let captured = false
  plane.setPointerCapture = () => { captured = true }
  plane.hasPointerCapture = () => captured
  plane.releasePointerCapture = () => { captured = false }
  async function pointer(type: string, x: number, y: number) {
    await act(async () => {
      const event = new dom.window.MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      plane.dispatchEvent(event)
    })
  }
  const initial = field
  await pointer('pointerdown', 500, 400)
  await pointer('pointermove', 650, 360)
  await pointer('pointerup', 650, 360)
  assert.ok(camera.yaw > 0 && camera.elevation > defaultCamera.elevation)
  assert.equal(field, initial)
  assert.equal(starts, 0, 'rotation must not begin a painting stroke')
  await click(host.querySelector('.potential-tools button')!)
  const pixel = planeProjection(1000, 800, 1, camera)(1, 2)
  await pointer('pointerdown', ...pixel)
  await pointer('pointerup', ...pixel)
  const index = Math.round(6 / config.height * config.ny) * config.nx + Math.round(7 / config.width * config.nx)
  assert.equal(field[index], config.barrierHeight)
  assert.equal(starts, 1)
})

test('end-time controls commit valid values and extending a completed run preserves its time', async () => {
  window.location.hash = 'double-slit'
  let lecture: ReturnType<typeof usePresentation>
  function Controls() {
    lecture = usePresentation()
    return <SimulationControls endTime={lecture.endTime} onEndTime={lecture.changeEndTime} onResetView={lecture.resetView} />
  }
  await act(async () => root.render(<Controls />))
  await act(async () => { lecture!.onTime(1.15); lecture!.onComplete() })
  const input = host.querySelector<HTMLInputElement>('input[type="number"]')!
  await act(async () => {
    input.focus()
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, '5')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  await act(async () => input.blur())
  assert.equal(lecture!.endTime, 5)
  assert.equal(lecture!.time, 1.15)
  assert.equal(lecture!.running, false)
  await act(async () => lecture!.togglePlay())
  assert.equal(lecture!.running, true)
  assert.equal(lecture!.time, 1.15)
  assert.equal(lecture!.reset, 0, 'Play continues instead of resetting')
  await act(async () => {
    input.focus()
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, '')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  await act(async () => input.blur())
  assert.equal(lecture!.endTime, 5)
  assert.equal(input.value, '5')
  await act(async () => {
    input.focus()
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, '5.0004')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  await act(async () => input.blur())
  assert.equal(input.value, '5', 'rounded values are displayed even when the limit stays the same')
})

test('polarization scene menu uses its own scene names and direct selections', async () => {
  const { polarization } = await import('../src/content/polarization')
  const selected: number[] = []
  await act(async () => root.render(<SceneMenu scene={6} scenes={polarization.scenes} onSelect={i => selected.push(i)} />))
  for (let i = 0; i < 7; i++) {
    await click(host.querySelector('.menu-trigger')!)
    const options = host.querySelectorAll('nav button')
    assert.equal(options.length, 7)
    assert.ok(options[i].textContent!.includes(polarization.scenes[i].nav))
    await click(options[i])
    assert.equal(selected.at(-1), i)
  }
})

test('lecture library offers both lectures with working scene destinations', async () => {
  const { LectureLibrary } = await import('../src/components/LectureLibrary')
  await act(async () => root.render(<LectureLibrary />))
  assert.equal(host.querySelector('[aria-label="Explore polarization"]')!.getAttribute('href'), '#polarization/pulse')
  assert.equal(host.querySelector('[aria-label="Explore quantum mechanics"]')!.getAttribute('href'), '#classical')
})

test('polarization direct entry, analyzer control, scene navigation, and reset', async () => {
  const { PolarizationLecture } = await import('../src/polarization/PolarizationLecture')
  const oldMedia = window.matchMedia
  window.matchMedia = () => ({ matches: true }) as MediaQueryList
  try {
    window.history.replaceState(null, '', '#polarization/partial')
    await act(async () => root.render(<PolarizationLecture />))
    assert.equal(host.querySelector('h1')!.textContent, 'Rotate. Measure. Compare.')
    assert.ok(host.querySelector('.polar-reading strong')!.textContent!.includes('80.0'))
    const angle = host.querySelector<HTMLInputElement>('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(angle, '90')
      angle.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    assert.ok(host.querySelector('.polar-reading strong')!.textContent!.includes('20.0'))
    await click(host.querySelector('[aria-label="Reset"]')!)
    assert.ok(host.querySelector('.polar-reading strong')!.textContent!.includes('80.0'))
    await act(async () => {
      window.history.replaceState(null, '', '#polarization/brewster')
      window.dispatchEvent(new dom.window.HashChangeEvent('hashchange'))
    })
    assert.equal(host.querySelector('h1')!.textContent, 'One angle removes the glare component.')
    await click(Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Set Brewster angle')!)
    assert.ok(host.querySelector('svg.optics-diagram')!.textContent!.includes('p · 0.00%'))
    assert.equal(host.querySelector('[aria-label="Choose lecture"]')!.getAttribute('href'), '#')
    await act(async () => root.render(<div />))
  } finally { window.matchMedia = oldMedia }
})

test('home-page language switch translates both lectures and persists the selection', async () => {
  const { LectureLibrary } = await import('../src/components/LectureLibrary')
  const { TopBar } = await import('../src/components/TopBar')
  const { SceneAnnotations } = await import('../src/components/SceneAnnotations')
  const { NicolDiagram, BrewsterDiagram } = await import('../src/polarization/OpticsDiagrams')
  const { setLanguage, readSavedLanguage, getCopy, languageKey } = await import('../src/content/i18n')
  try {
    await act(async () => { setLanguage('en'); root.render(<LectureLibrary />) })
    const russian = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Русский')!
    await click(russian)
    assert.equal(russian.getAttribute('aria-pressed'), 'true')
    assert.equal(document.documentElement.lang, 'ru')
    assert.equal(window.localStorage.getItem(languageKey), 'ru')
    assert.equal(readSavedLanguage(), 'ru', 'a reload reads the saved language')
    assert.ok(host.querySelector('h1')!.textContent!.includes('Физика'))
    assert.equal(host.querySelector('[aria-label="Изучить поляризацию"]')!.getAttribute('href'), '#polarization/pulse')
    assert.equal(host.querySelector('[aria-label="Изучить квантовую механику"]')!.getAttribute('href'), '#classical')
    await act(async () => root.render(<><TopBar fullscreen={false} onFullscreen={() => {}} /><SceneAnnotations scene={0} density={false} /><SceneMenu scene={0} onSelect={() => {}} /></>))
    assert.ok(host.textContent!.includes('Уравнение Шрёдингера'))
    assert.ok(host.textContent!.includes('У частицы есть положение.'))
    assert.ok(host.querySelector('[aria-label="Выбрать лекцию"]'))
    await click(host.querySelector('.menu-trigger')!)
    assert.ok(host.querySelector('nav')!.textContent!.includes('Классическая частица'))
    assert.equal(getCopy().measurement, 'Измерение', 'Pixi labels use the selected language too')
    await act(async () => root.render(<><NicolDiagram /><BrewsterDiagram angle={56.31} index={1.5} /></>))
    assert.ok(host.textContent!.includes('Кальцит'))
    assert.ok(host.textContent!.includes('ОТРАЖЕНИЕ ПО ФРЕНЕЛЮ'))
    await act(async () => root.render(<LectureLibrary />))
    const english = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'English')!
    await click(english)
    assert.equal(document.documentElement.lang, 'en')
    assert.equal(window.localStorage.getItem(languageKey), 'en')
    assert.ok(host.querySelector('[aria-label="Explore polarization"]'))
  } finally { await act(async () => { setLanguage('en'); root.render(<div />) }) }
})

test('language preference handles invalid storage values and unavailable storage', async () => {
  const { setLanguage, getLanguage, readSavedLanguage, languageKey } = await import('../src/content/i18n')
  window.localStorage.setItem(languageKey, 'unsupported')
  assert.equal(readSavedLanguage(), 'en')
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('Storage disabled') } })
    assert.equal(readSavedLanguage(), 'en')
    assert.doesNotThrow(() => setLanguage('ru'))
    assert.equal(getLanguage(), 'ru')
  } finally {
    Object.defineProperty(window, 'localStorage', original)
    await act(async () => setLanguage('en'))
  }
})

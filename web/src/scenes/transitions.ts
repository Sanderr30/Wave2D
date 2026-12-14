import { gsap } from 'gsap'
import type { SceneIndex } from '../content/en'

/** Commit the new scene at the softest point; 5 → 6 keeps its geometric morph. */
export function createSceneTransition(target: HTMLElement | null, from: SceneIndex, to: SceneIndex, reducedMotion: boolean, commit: () => void) {
  if (target) gsap.set(target, { clearProps: 'filter,opacity' })
  if (!target || (from === 4 && to === 5) || reducedMotion) {
    commit()
    return null
  }
  return gsap.timeline()
    .to(target, { filter: 'blur(9px)', opacity: 0.15, duration: 0.22, ease: 'power2.in' })
    .call(commit)
    .to(target, { filter: 'blur(0px)', opacity: 1, duration: 0.46, ease: 'power2.out' })
    .set(target, { clearProps: 'filter,opacity' })
}

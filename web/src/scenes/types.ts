import type { Graphics, Text } from 'pixi.js'
import type { Camera } from './projection'

export interface VisualState {
  camera: Camera
  time: number
  progress: number
  densityMix: number
  simulationMix: number
  potential: Float32Array
  slitWidth: number
  samples: number[]
  observations: number[]
  measurementPosition: number
  measurementAge: number
  measurementCount: number
  field: Float32Array | null
}

export interface Layers {
  grid: Graphics
  fill: Graphics
  glow: Graphics
  lines: Graphics
  details: Graphics
  label: Text
  xLabel: Text
  yLabel: Text
}

export type Point = [number, number]

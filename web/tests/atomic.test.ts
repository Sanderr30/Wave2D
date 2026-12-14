import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addElectron, collisionLoss, dipoleAllowed, energy, franckCurrent, hybridCoefficients, orbitalCloud, orbitalDensity, photon, radius, rutherfordPath, scatteringAngle, tetrahedron, tetrahedralAngle, validQuantumNumbers } from '../src/atomic/physics'

test('hydrogenic energies, Bohr radii, and spectral series have the correct scales', () => {
  assert.ok(Math.abs(radius(1) - 52.9) < .03)
  assert.equal(radius(3), radius(1) * 9)
  assert.equal(radius(2, 2), radius(2) / 2)
  assert.equal(energy(1, 2), energy(1) * 4)
  assert.ok(Math.abs(photon(3, 2).nm - 656.1) < .2)
  assert.ok(Math.abs(photon(2, 1).nm - 121.5) < .2)
  assert.ok(photon(4, 3).nm > 1800)
  assert.throws(() => photon(1, 2), RangeError)
  assert.throws(() => photon(2, 2), RangeError)
})
test('Rutherford trajectories approach the correct impact parameter, remain outside closest approach, and backscatter head-on', () => {
  for (const b of [.2, .65, 1.4]) {
    const points = rutherfordPath(b)
    assert.ok(points[0][0] < 0)
    assert.ok(Math.abs(points[0][1] - b) < .02)
    const closest = Math.min(...points.map(([x, y]) => Math.hypot(x, y)))
    assert.ok(Math.abs(closest - .22 * (1 + Math.sqrt(1 + (b / .22) ** 2))) < 1e-10)
    const mirrored = rutherfordPath(-b)
    points.forEach(([x, y], i) => { assert.equal(mirrored[i][0], x); assert.equal(mirrored[i][1], -y) })
  }
  const headOn = rutherfordPath(0)
  assert.ok(headOn.every(([x, y]) => x <= -.44 && y === 0))
  assert.equal(scatteringAngle(0), 180)
  assert.ok(scatteringAngle(.2) > scatteringAngle(1))
})
test('mercury energy losses are quantized and the schematic current dips at thresholds', () => {
  assert.deepEqual(collisionLoss(4), { collisions: 0, remaining: 4 })
  assert.equal(collisionLoss(14.7).collisions, 3)
  assert.ok(collisionLoss(14.7).remaining < 1e-12)
  for (const voltage of [4.9, 9.8, 14.7, 19.6]) assert.ok(franckCurrent(voltage) < franckCurrent(voltage - .2))
})
test('hydrogen orbitals normalize, have the expected nodes, and agree for ±m', () => {
  const states = [[1, 0, 0], [2, 0, 0], [2, 1, 0], [2, 1, 1], [3, 2, 0], [4, 3, 2]]
  for (const [n, l, m] of states) {
    let integral = 0
    const dr = 12 * n * n / 600, dc = 2 / 160
    for (let i = 0; i < 600; i++) for (let j = 0; j < 160; j++) {
      const r = (i + .5) * dr, c = -1 + (j + .5) * dc
      integral += orbitalDensity(n, l, m, r, c) * r * r * dr * dc * 2 * Math.PI
    }
    assert.ok(Math.abs(integral - 1) < .003, `${n},${l},${m}: integral ${integral}`)
    assert.equal(orbitalDensity(n, l, m, 2.3, .4), orbitalDensity(n, l, -m, 2.3, .4))
  }
  assert.ok(Math.abs(orbitalDensity(1, 0, 0, 0, .5) - 1 / Math.PI) < 1e-12)
  assert.equal(orbitalDensity(2, 0, 0, 2, .5), 0)
  assert.equal(orbitalDensity(2, 1, 0, 2, 0), 0)
  assert.ok(validQuantumNumbers(4, 3, -3))
  assert.ok(!validQuantumNumbers(2, 2, 0))
  assert.ok(!validQuantumNumbers(2, 1, 2))
})
test('orbital cloud sampling reproduces radial and angular probability rather than a surface', () => {
  const points = orbitalCloud(1, 0, 0, 12000)
  const meanR = points.reduce((sum, p) => sum + Math.hypot(...p), 0) / points.length
  assert.ok(Math.abs(meanR - 1.5) < .04)
  assert.deepEqual(points.slice(0, 5), orbitalCloud(1, 0, 0, 5))
  for (const [m, expected] of [[0, .6], [1, .2]]) {
    const cloud = orbitalCloud(2, 1, m, 12000)
    const meanCos2 = cloud.reduce((sum, p) => sum + p[2] ** 2 / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2), 0) / cloud.length
    assert.ok(Math.abs(meanCos2 - expected) < .02)
  }
  assert.throws(() => orbitalCloud(1, 1, 0), RangeError)
})
test('Pauli exclusion rejects duplicate spins and excess electrons without mutating the shell', () => {
  const shell = [[1], [], []]
  assert.equal(addElectron(shell, 0, 1), null)
  const paired = addElectron(shell, 0, -1)!
  assert.deepEqual(paired, [[1, -1], [], []])
  assert.deepEqual(shell, [[1], [], []])
  assert.equal(addElectron(paired, 0, 1), null)
  assert.equal(addElectron(shell, 3, 1), null)
})
test('electric-dipole selection rules and tetrahedral hybrid basis obey their constraints', () => {
  assert.ok(dipoleAllowed(1, 0, 0, 0))
  assert.ok(!dipoleAllowed(0, 0, 0, 0))
  assert.ok(!dipoleAllowed(2, 2, 1, 0))
  assert.ok(!dipoleAllowed(1, 0, 0, 0, true))
  assert.ok(Math.abs(tetrahedralAngle - 109.47122) < .00001)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const dot = tetrahedron[i].reduce((sum, value, k) => sum + value * tetrahedron[j][k], 0)
    assert.ok(Math.abs(dot - (i === j ? 1 : -1 / 3)) < 1e-12)
    const overlap = hybridCoefficients[i].reduce((sum, value, k) => sum + value * hybridCoefficients[j][k], 0)
    assert.equal(overlap, i === j ? 1 : 0)
  }
})

import { test } from 'node:test'
import { sternGerlach, transitionPairs, spectralSeries, spectralCoordinate } from '../src/atomic/physics'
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
  const states: number[][] = []
  for (let n = 1; n <= 4; n++)
    for (let l = 0; l < n; l++)
      for (let m = -l; m <= l; m++) states.push([n, l, m])
  assert.equal(states.length,30)
  for (const [n, l, m] of states) {
    let integral = 0
    const dr = 12 * n * n / 600, dc = 2 / 240
    for (let i = 0; i < 600; i++) for (let j = 0; j < 240; j++) {
      const r = (i + .5) * dr, c = -1 + (j + .5) * dc
      integral += orbitalDensity(n, l, m, r, c) * r * r * dr * dc * 2 * Math.PI
    }
    assert.ok(Math.abs(integral - 1) < .003, `${n},${l},${m}: integral ${integral}`)
    assert.equal(orbitalDensity(n, l, m, 2.3, .4), orbitalDensity(n, l, -m, 2.3, .4))
    assert.deepEqual(orbitalCloud(n,l,m,100),orbitalCloud(n,l,-m,100))
  }
  assert.ok(Math.abs(orbitalDensity(1, 0, 0, 0, .5) - 1 / Math.PI) < 1e-12)
  assert.equal(orbitalDensity(2, 0, 0, 2, .5), 0)
  assert.equal(orbitalDensity(2, 1, 0, 2, 0), 0)
  assert.ok(validQuantumNumbers(4, 3, -3))
  assert.ok(!validQuantumNumbers(2, 2, 0))
  assert.ok(!validQuantumNumbers(2, 1, 2))
})

test('all 15 spectral lines keep the selected series and remain within the log axis', () => {
  const lines = new Set<number>()
  for (let lower = 1; lower <= 5; lower++) {
    const series = spectralSeries(lower)
    assert.equal(series.length, 6 - lower)
    for (const [i, nm] of series.entries()) {
      const upper = lower + i + 1
      // Check independently from CODATA R∞ in m⁻¹, ignoring nuclear recoil.
      const expected = 1e9 / (10973731.568157 * (1 / lower ** 2 - 1 / upper ** 2))
      assert.ok(Math.abs(nm / expected - 1) < 1e-8)
      const x = spectralCoordinate(nm)
      assert.ok(x > 0 && x < 1)
      if (i > 0) assert.ok(x < spectralCoordinate(series[i-1]))
      lines.add(nm)
    }
  }
  assert.equal(lines.size,15)
})

test('Stern–Gerlach paths are tangent to the drift at exit and reverse with the field gradient', () => {
  const length = 260 / 540, h = 1e-6
  for (const g of [-1,-.42,0,.7,1]) {
    const y = (u: number) => sternGerlach(u, length, g, .5)
    assert.equal(Math.abs(y(0)),0)
    assert.ok(Math.abs(y(1)+g)<1e-14)
    assert.ok(Math.abs(y(length)-4*y(length/2))<1e-14)
    const before = (y(length)-y(length-h))/h
    const after = (y(length+h)-y(length))/h
    assert.ok(Math.abs(before-after)<2e-6)
    assert.ok(Math.abs(after-(y(1)-y(length))/(1-length))<1e-9)
    for(let i=0;i<=100;i++) {
      const u=i/100
      assert.ok(Math.abs(y(u)+sternGerlach(u,length,-g,.5))<1e-14)
      assert.ok(Math.abs(y(u)+sternGerlach(u,length,g,-.5))<1e-14)
      if(!g) assert.equal(Math.abs(y(u)),0)
    }
  }
})

test('Zeeman E1 branches cover valid sublevels, including all nine 3d → 2p pairs', () => {
  assert.deepEqual([0,1,2,3].map(i=>transitionPairs(i,false).length),[3,0,9,0])
  for (let i=0;i<4;i++) {
    assert.deepEqual(transitionPairs(i,true),[])
    const pairs = transitionPairs(i,false)
    assert.ok(pairs.every(({from,to})=>Math.abs(from-to)<=1))
    assert.equal(pairs.length,new Set(pairs.map(({from,to})=>[from,to].join(','))).size)
  }
  const pairs = transitionPairs(2,false)
  assert.deepEqual([-1,0,1].map(m=>pairs.filter(({from,to})=>from-to===m).length),[3,3,3])
  assert.ok(!dipoleAllowed(1,2,2,1))
  assert.ok(!dipoleAllowed(-1,0,0,0))
  assert.ok(!dipoleAllowed(1,.5,0,0))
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

/** In-place radix-2 complex FFT. Inverse includes 1/N normalization. */
export function fft(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length
  if (n < 2 || (n & (n - 1)) !== 0 || im.length !== n) throw new Error('FFT size must be a power of two')
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const r = re[i]; re[i] = re[j]; re[j] = r
      const v = im[i]; im[i] = im[j]; im[j] = v
    }
  }
  for (let length = 2; length <= n; length *= 2) {
    const angle = (inverse ? 2 : -2) * Math.PI / length
    const wr = Math.cos(angle), wi = Math.sin(angle)
    for (let offset = 0; offset < n; offset += length) {
      let ur = 1, ui = 0
      for (let j = 0; j < length / 2; j++) {
        const a = offset + j, b = a + length / 2
        const vr = re[b] * ur - im[b] * ui
        const vi = re[b] * ui + im[b] * ur
        re[b] = re[a] - vr; im[b] = im[a] - vi
        re[a] += vr; im[a] += vi
        const next = ur * wr - ui * wi
        ui = ur * wi + ui * wr; ur = next
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}

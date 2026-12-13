export const trimLinks = [
  ['classic-trim-feed-junction','APU junction','وصلة التغذية','fuel'],
  ['classic-gallery-lp','Pressure switch','مفتاح الضغط','fuel'],
  ['classic-gallery-one-way','Restrictor','محدّد التدفق','fuel'],
  ['fuel-trim-line-isolation','Isolation valve','صمام العزل','fuel'],
  ['classic-apu-forward-pump','Forward pump','المضخة الأمامية','fuel'],
  ['classic-apu-aft-pump','Aft pump','المضخة الخلفية','fuel'],
  ['classic-gallery-depress','Pressure release','تفريغ الضغط','fuel'],
] as const

export function onTrimTrace(id: string | null) {
  return trimLinks.some(([key]) => key === id)
}

// Only gate the branches whose change of supply is shown in NT28 pp.195–196.
// The common line to the running APU stays supplied throughout the exercise.
export function trimBranchOpen(id: string, lowPressure: boolean) {
  switch (id) {
    case 'collector-to-apu-forward':
    case 'forward-apu-to-isolation':
      return lowPressure
    case 'classic-gallery-trim-feed':
    case 'gallery-to-trim-pipe':
    case 'trim-tank-inlet-branch':
    case 'trim-fill-into-tank':
      return !lowPressure
    case 'trim-tank-discharge':
    case 'trim-pickup':
    case 'trim-return-to-trunk':
      return false
    default:
      return true
  }
}

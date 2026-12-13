export const refuelTanks = [
  ['left', 'Left main', 'الرئيسي الأيسر'],
  ['centre', 'Centre', 'الأوسط'],
  ['right', 'Right main', 'الرئيسي الأيمن'],
] as const

export type RefuelTank = typeof refuelTanks[number][0]
export type RefuelCase = 'filling' | 'weight' | 'volume' | 'overfill'
export type RefuelExercise = { tank: RefuelTank; example: RefuelCase }

export function valveTank(id: string | null) {
  return refuelTanks.find(([key]) => id === 'fuel-refuel-valves-' + key)?.[0]
}

export function onRefuelTrace(id: string | null) {
  return id?.startsWith('fuel-refuel-') || id === 'fuel-surge-overfill' || id === 'fuel-quantity-processor'
}

export function pairOpen({ example, tank }: RefuelExercise, pair: RefuelTank) {
  return example !== 'overfill' && (example === 'filling' || tank !== pair)
}

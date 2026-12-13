export const ENERGY_MAX = 5;
export const ENERGY_REFILL_COST = 40;

export type EnergyRefillState =
  | { state: 'full' }
  | { state: 'used-today' }
  | { state: 'insufficient'; missing: number; cost: number }
  | { state: 'available'; cost: number };

/**
 * The single place that decides whether the gem refill button can do anything.
 * The server re-checks all four cases inside `refill_energy_with_gems`, so this
 * only drives the copy and the disabled state.
 */
export function energyRefillState(input: {
  energy: number;
  gems: number;
  usedToday: boolean;
  cost?: number;
}): EnergyRefillState {
  const cost = input.cost ?? ENERGY_REFILL_COST;
  if (input.energy >= ENERGY_MAX) return { state: 'full' };
  if (input.usedToday) return { state: 'used-today' };
  if (input.gems < cost) return { state: 'insufficient', missing: cost - input.gems, cost };
  return { state: 'available', cost };
}

/**
 * Night view: the exterior after dark, with the aircraft's own exterior lights on
 * (exteriorLights.ts). It replaces the chosen backdrop while it is on; the Systems
 * view keeps its own dark look. `?night=1` opens an aircraft with it on.
 */
import { create } from 'zustand'

interface NightState {
  on: boolean
  toggle: () => void
}

const fromLink = new URLSearchParams(window.location.search).get('night') === '1'

export const useNight = create<NightState>((set) => ({
  on: fromLink,
  toggle: () => set((s) => ({ on: !s.on })),
}))

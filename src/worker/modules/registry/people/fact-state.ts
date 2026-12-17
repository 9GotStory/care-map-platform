import type { MedicalDevice } from '@shared/schemas/medical-device';
import type { MedicalDeviceDependency } from '../public-contract';
import type { DeviceDependencyRow } from './person-repository';

/**
 * What is known of a fact that may be "none" (#16; #1 stories 107, 108): something
 * in effect; else the "none" while it stands; else not recorded. Ending the last
 * one establishes nothing (Product Owner, 2026-12-15).
 */
export type FactState = 'recorded' | 'none' | 'not_recorded';

export function factStateOf(inEffect: number, noneState: 'none' | 'withdrawn' | null): FactState {
  if (inEffect > 0) return 'recorded';
  return noneState === 'none' ? 'none' : 'not_recorded';
}

/** A Person's Medical Device Dependency as the Public Contract gives it. */
export function medicalDeviceDependencyOf(
  devicesInEffect: readonly MedicalDevice[],
  noDeviceState: 'none' | 'withdrawn' | null,
): MedicalDeviceDependency {
  const state = factStateOf(devicesInEffect.length, noDeviceState);
  return state === 'recorded' ? { state, devices: [...devicesInEffect] } : { state };
}

/** The same from a row as the repository reads it. */
export const deviceDependencyFrom = (row: DeviceDependencyRow) =>
  medicalDeviceDependencyOf(JSON.parse(row.devicesJson) as MedicalDevice[], row.noDeviceState);

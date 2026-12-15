import type { BackendModuleManifest } from '../platform/modules/manifest';
import { floodModule } from './flood/manifest';
import { pm25Module } from './pm25/manifest';
import { registryModule } from './registry/manifest';

/**
 * The composition root's list of Modules (ADR-0015): each is registered here by
 * a direct import, and nowhere else. Being listed activates nothing.
 */
export const MODULES: readonly BackendModuleManifest[] = [registryModule, floodModule, pm25Module];

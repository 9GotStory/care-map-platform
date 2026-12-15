import type { FrontendModuleManifest } from './manifest';
import { floodFrontend } from './flood/manifest';
import { pm25Frontend } from './pm25/manifest';
import { registryFrontend } from './registry/manifest';

/** The client's composition root (ADR-0015): each Module's frontend manifest, by direct import. */
export const FRONTEND_MODULES: readonly FrontendModuleManifest[] = [
  registryFrontend,
  floodFrontend,
  pm25Frontend,
];

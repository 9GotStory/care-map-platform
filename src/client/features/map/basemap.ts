import type { ReactNode } from 'react';
import type { PageRead } from '@/lib/use-page-read';
import type { Extent, Size, View } from './viewport';

/**
 * What a map is drawn on: the port every basemap provider stands behind (ADR-0031). It is told
 * only what part of the world is on screen. Dwellings and people are a layer of our own above
 * it, so none of them can reach a provider (BEH-056). Until OI-35 chooses one, the only basemap
 * is the self-hosted boundaries.
 */
export interface Basemap {
  /** What it covers; null when it has nothing to draw. */
  extent: Extent | null;
  draw: (view: View, size: Size) => ReactNode;
}

/** A basemap as it is read; `basemap` is there once the read is ready. */
export interface BasemapSource {
  read: PageRead;
  basemap: Basemap | undefined;
}

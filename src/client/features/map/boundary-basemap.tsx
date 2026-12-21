import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { REGISTRY_MODULE } from '@shared/modules/registry';
import { boundariesClient, okBody } from '@/lib/api';
import type { Basemap, BasemapSource } from './basemap';
import { Boundaries, type Outline } from './boundaries';
import { extentOf, worldOf } from './viewport';

type Subdistrict = InferResponseType<
  typeof boundariesClient.index.$get,
  200
>['subdistricts'][number];

const boundariesQueryOptions = queryOptions({
  queryKey: [REGISTRY_MODULE.moduleId, 'boundaries'] as const,
  // They change only with the deployment's configuration.
  staleTime: Infinity,
  queryFn: async () =>
    okBody(await boundariesClient.index.$get(), (code) => new Error(code ?? 'UNKNOWN')),
});

/** The self-hosted subdistrict boundaries, a reference layer only (story 64). */
export function useBoundaryBasemap(): BasemapSource {
  const { data, isError, isFetching, refetch } = useQuery({
    ...boundariesQueryOptions,
    // Boundaries that cannot be drawn are an error of this read, like none at all.
    select: boundaryBasemap,
  });
  return {
    state: data
      ? { status: 'ready', basemap: data }
      : { status: isError && !isFetching ? 'unavailable' : 'loading' },
    retry: () => void refetch(),
  };
}

function boundaryBasemap({ subdistricts }: { subdistricts: Subdistrict[] }): Basemap {
  const outlines = subdistricts.map(({ code, name, boundary }): Outline => ({
    code,
    name,
    rings: boundary.flatMap((polygon) =>
      polygon.map((ring) =>
        ring.map(([longitude = 0, latitude = 0]) => worldOf({ longitude, latitude })),
      ),
    ),
  }));
  return {
    extent: extentOf(outlines.flatMap(({ rings }) => rings.flat())),
    draw: (view, size) => <Boundaries outlines={outlines} view={view} size={size} />,
  };
}

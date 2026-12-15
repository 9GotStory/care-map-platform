/**
 * What the PM2.5 Module's backend and frontend manifests share (ADR-0015): the
 * Module ID they agree on, which never changes, and the name it is shown under.
 */
export const PM25_MODULE = {
  moduleId: 'pm25',
  displayName: 'ฝุ่น PM2.5',
} as const;

/** Where the Module serves its watch view, under its Module path (#41). */
export const PM25_WATCH_PATH = '/watch';

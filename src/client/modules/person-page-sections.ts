import { createContext, useContext } from 'react';
import type { PersonPageSection } from './manifest';

/**
 * The person page sections of the Activated Modules that are for this user's roles.
 * The shell provides them, so the page that shows them names no other Module and a
 * new one is added without changing it (ADR-0013, ADR-0015).
 */
export const PersonPageSections = createContext<readonly PersonPageSection[]>([]);

/**
 * What the query key of every Module's section begins with. A section rests on registry facts,
 * so the page reads them all again when one of the Person's facts changes (#44).
 */
export const personSectionsKey = (handle: string) => ['person-page-section', handle] as const;

export const usePersonPageSections = () => useContext(PersonPageSections);

import { useCallback, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { EventListPage, ListedPerson, MappedPerson } from './flood-queries';

/** How a row chosen on the map comes into view; `focus` takes the keyboard to it as well. */
export type Reveal = 'scroll' | 'focus';

/**
 * Whoever is chosen, in the list or on the map: one person, marked in both (Spec #2 story 61).
 * A choice on the map turns the list to their page and never keeps the list to anything.
 */
export function useMapSelection({
  read,
  page,
  setPage,
}: {
  /** The list as read for what is asked; not one that stands in for it. */
  read: EventListPage | undefined;
  page: number;
  setPage: (page: number) => void;
}) {
  const [chosenKey, setChosenKey] = useState<string>();
  const [reveal, setReveal] = useState<{ page: number; how: Reveal }>();
  /** Too narrow for both, the page shows one of the two at a time. */
  const [side, setSide] = useState<'list' | 'map'>('list');
  const panel = useRef<HTMLElement>(null);
  const leftAt = useRef(0);
  const onRevealed = useCallback(() => setReveal(undefined), []);

  const letGo = () => {
    setChosenKey(undefined);
    setReveal(undefined);
  };
  const selected = read?.map.places
    .flatMap(({ people }) => people)
    .find(({ personKey }) => personKey === chosenKey);
  // Whoever has left the list is let go, not taken up again should they come back.
  if (chosenKey !== undefined && read && !selected) letGo();
  // Not on the page they were on a moment ago: their row is not waited for.
  const missed =
    reveal?.page === read?.page && !read?.people.some(({ personKey }) => personKey === chosenKey);
  if (reveal && read && missed) setReveal(undefined);

  const bringUp = (person: MappedPerson, how: Reveal) => {
    setReveal({ page: person.page, how });
    if (person.page !== page) setPage(person.page);
  };
  return {
    panel,
    side,
    /** By the toggle: the list comes back at whoever is chosen, or where it was left. */
    showSide: (next: 'list' | 'map') => {
      if (next === side) return;
      if (next === 'map') leftAt.current = window.scrollY;
      flushSync(() => setSide(next));
      if (next === 'map') return;
      if (selected?.page === page) bringUp(selected, 'scroll');
      else if (leftAt.current > 0) window.scrollTo({ top: leftAt.current });
    },
    selected,
    onRevealed,
    /** How this person's row is to come into view, if it is. */
    revealOf: ({ personKey }: ListedPerson) => (personKey === chosenKey ? reveal?.how : undefined),
    selectInList: ({ personKey }: ListedPerson, button: HTMLElement) => {
      if (personKey === chosenKey) return letGo();
      leftAt.current = window.scrollY;
      flushSync(() => {
        setChosenKey(personKey);
        setSide('map');
      });
      // The list has given way to the map, and the button with it: the keyboard goes on from there.
      if (button.getClientRects().length === 0) panel.current?.focus();
    },
    selectOnMap: (person: MappedPerson) => {
      if (person.personKey === chosenKey) return letGo();
      setChosenKey(person.personKey);
      bringUp(person, 'scroll');
    },
    /** Back from the map to their row. */
    showInList: () => {
      if (!selected) return;
      setSide('list');
      bringUp(selected, 'focus');
    },
  };
}
export type MapSelection = ReturnType<typeof useMapSelection>;

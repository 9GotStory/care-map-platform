import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

/**
 * How long `findBy…` and `waitFor` wait. The default, 1 second, runs out on a busy machine
 * before a page has loaded (9GotStory/care-map#276). It stays well below `testTimeout` in
 * vitest.client.config.ts, so that what never came is named, not only that time ran out.
 */
configure({ asyncUtilTimeout: 5_000 });

/**
 * jsdom has no showModal or close. These do what the tests rely on as a browser does it:
 * the dialog opens and takes the keyboard, Escape asks to cancel, and closing gives the
 * keyboard back to what had it. What lies behind it stays reachable, unlike in a browser.
 */
const before = new WeakMap<HTMLDialogElement, Element | null>();
const onEscape = new WeakMap<HTMLDialogElement, (event: KeyboardEvent) => void>();

HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  before.set(this, document.activeElement);
  this.setAttribute('open', '');
  const listener = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    if (this.dispatchEvent(new Event('cancel', { cancelable: true }))) this.close();
  };
  onEscape.set(this, listener);
  document.addEventListener('keydown', listener);
  this.querySelector<HTMLElement>('[autofocus], input, button')?.focus();
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  if (!this.hasAttribute('open')) return;
  this.removeAttribute('open');
  const listener = onEscape.get(this);
  if (listener) document.removeEventListener('keydown', listener);
  const opener = before.get(this);
  if (opener instanceof HTMLElement) opener.focus();
  queueMicrotask(() => this.dispatchEvent(new Event('close')));
};

/** jsdom lays nothing out, so no element ever has a size to report, nor a pointer to hold. */
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.setPointerCapture = () => {};

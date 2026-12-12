// Adds the DOM matchers (toBeInTheDocument, toHaveTextContent, ...) to Vitest's expect.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());

// jsdom does no layout, so it has no scrollIntoView; pages call it to keep a highlighted row in view
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

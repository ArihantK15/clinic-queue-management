import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'confirm').mockReturnValue(true); // "Are you sure?" dialogs are accepted
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

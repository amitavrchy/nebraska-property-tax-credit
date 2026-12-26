import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { setAccess } from '../src/kit/api';

// jsdom has no <dialog> behaviour yet.
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };
afterEach(() => { cleanup(); setAccess(null); sessionStorage.clear(); localStorage.clear(); vi.unstubAllGlobals(); });

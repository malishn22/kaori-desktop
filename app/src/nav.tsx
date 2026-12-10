// Opening the page a bullet lives on, from anywhere: search results, a thread's "→ name", a
// collection's list of threads. The app frame owns the pages and provides it.
import { createContext, useContext } from 'react';
import type { Place } from './api';

const Ctx = createContext<(place: Place) => void>(() => {});

export const NavProvider = Ctx.Provider;

export function useGoTo() {
  return useContext(Ctx);
}

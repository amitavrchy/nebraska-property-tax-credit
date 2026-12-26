import { DependencyList, FormEvent, useCallback, useEffect, useRef, useState } from 'react';

/** Loads data and ignores answers that arrive after the inputs changed. */
export function useLoad<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, set] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const run = useRef(0), latest = useRef(fn);
  latest.current = fn;
  const reload = useCallback(async () => {
    const id = ++run.current;
    set((s) => ({ ...s, loading: true, error: undefined }));
    try { const data = await latest.current(); if (id === run.current) set({ data, loading: false }); }
    catch (error) { if (id === run.current) set((s) => ({ ...s, error, loading: false })); }
  }, []);
  useEffect(() => { void reload(); return () => { run.current++; }; }, [reload, ...deps]); // eslint-disable-line
  const setData = useCallback((data: T) => { run.current++; set({ data, loading: false }); }, []);
  return { ...state, reload, setData };
}

/** Runs one action at a time and keeps its error for display. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>();
  const going = useRef(false), latest = useRef(fn);
  latest.current = fn;
  const run = useCallback(async (...a: A): Promise<R | undefined> => {
    if (going.current) return undefined;
    going.current = true; setBusy(true); setError(undefined);
    try { return await latest.current(...a); } catch (e) { setError(e); return undefined; } finally { going.current = false; setBusy(false); }
  }, []);
  return { run, busy, error, clear: useCallback(() => setError(undefined), []) };
}

export type Errors<T> = Partial<Record<keyof T, string>>;
export function useForm<T extends object>(initial: T, validate: (v: T) => Errors<T>, submit: (v: T) => Promise<unknown>) {
  const [values, setValues] = useState(initial), [errors, setErrors] = useState<Errors<T>>({});
  const action = useAction(submit), form = useRef<HTMLFormElement>(null);
  const set = <K extends keyof T>(k: K, v: T[K]) => { setValues((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) { setTimeout(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return; }
    await action.run(values);
  };
  return { values, errors, set, setValues, bind: { ref: form, onSubmit, noValidate: true as const }, busy: action.busy, error: action.error };
}
export function useTitle(title: string, app: string) { useEffect(() => { document.title = `${title} | ${app}`; }, [title, app]); }
export function useDebounced<T>(value: T, ms = 300) {
  const [v, set] = useState(value);
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

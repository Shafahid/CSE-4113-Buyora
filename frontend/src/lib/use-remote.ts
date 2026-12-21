"use client";
import { useEffect, useState } from "react";
import { ApiError, errorMessage } from "./api-client";

export function featureError(error: unknown) {
  const message = errorMessage(error);
  return error instanceof ApiError && error.retryAfter !== undefined
    ? `${message} Try again in ${error.retryAfter} seconds.` : message;
}
export function isProcessing(item: { status: string }) {
  return item.status === "pending" || item.status === "processing";
}
export function hasProcessing(data: { items: { status: string }[] }) {
  return data.items.some(isProcessing);
}

// Cancel reads on selection changes and unmount. Poll saved jobs, never submit AI work automatically.
export function useRemote<T>(key: string, load: (signal: AbortSignal) => Promise<T>, poll?: (value: T) => boolean) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; loading: boolean; error: string }>({ key, loading: true, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;
    async function read(initial: boolean) {
      if (initial) setState((previous) => ({ key, data: previous.key === key ? previous.data : undefined, loading: true, error: "" }));
      try {
        const data = await load(controller.signal);
        if (controller.signal.aborted) return;
        const pending = poll?.(data);
        setState({ key, data, loading: false, error: pending && polls >= 100 ? "This is taking longer than expected. Refresh to check the saved result." : "" });
        if (pending && polls++ < 100) timer = setTimeout(() => void read(false), 3000);
      } catch (error) {
        if (!controller.signal.aborted) setState((previous) => ({ ...previous, key, loading: false, error: featureError(error) }));
      }
    }
    void read(true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [key, load, poll, revision]);
  return { ...(state.key === key ? state : { loading: true, error: "", data: undefined }), refresh: () => setRevision((value) => value + 1) };
}

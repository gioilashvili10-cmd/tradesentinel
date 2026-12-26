import type { ReactNode } from "react";
import { toast as sonner } from "sonner";

/**
 * Notifications. Same call style as before (`toast.success("Saved")`, `toast.error(...)`, `{ id, description, duration, action }`),
 * but they are written by the top bar itself: it grows downward, shows the message and folds back (see IslandToast).
 * Pages that have no top bar (sign-in, public pages) fall back to the plain corner toast so nothing is ever lost.
 */
export type ToastKind = "default" | "success" | "error" | "info" | "warning" | "loading" | "celebrate";

export interface ToastOptions {
  id?: string | number;
  description?: ReactNode;
  duration?: number;
  action?: { label: string; onClick: () => void };
  /** celebrate only: figures shown under the message, and a completed bar (0..1) */
  stats?: { label: string; value: string; tone?: "pos" | "neg" }[];
  progress?: { label: string; value: number };
}

export interface ToastItem {
  id: string | number;
  kind: ToastKind;
  title: ReactNode;
  description?: ReactNode;
  duration: number;
  action?: { label: string; onClick: () => void };
  stats?: ToastOptions["stats"];
  progress?: ToastOptions["progress"];
  /** bumps on every show/update, so the icon animation plays again */
  n: number;
}

type Listener = (t: ToastItem | null, dismissId?: string | number) => void;

const listeners = new Set<Listener>();
let mounted = 0;
let seq = 0;
let away = false;

/** While the top bar is put away (a full window is open), messages use the corner toast. */
export function setIslandAway(v: boolean) {
  away = v;
}

/** The top bar registers itself here while it is on screen. */
export function registerIsland(l: Listener): () => void {
  listeners.add(l);
  mounted += 1;
  return () => {
    listeners.delete(l);
    mounted -= 1;
  };
}

const DURATION: Record<ToastKind, number> = { default: 4200, info: 4200, success: 3200, warning: 5600, error: 6500, loading: Infinity, celebrate: 11000 };

function push(kind: ToastKind, title: ReactNode, opts?: ToastOptions): string | number {
  const id = opts?.id ?? `t${++seq}`;
  if (mounted > 0 && !away) {
    const item: ToastItem = {
      id,
      kind,
      title,
      description: opts?.description,
      duration: opts?.duration ?? (opts?.action ? Math.max(DURATION[kind], 8000) : DURATION[kind]),
      action: opts?.action,
      stats: opts?.stats,
      progress: opts?.progress,
      n: ++seq,
    };
    listeners.forEach((l) => l(item));
    return id;
  }
  // no top bar here: the plain corner toast
  const o = { id, description: opts?.description, duration: opts?.duration, action: opts?.action };
  if (kind === "default") sonner(title, o);
  else if (kind === "celebrate") sonner.success(title, o);
  else sonner[kind](title, o);
  return id;
}

export const toast = Object.assign((title: ReactNode, opts?: ToastOptions) => push("default", title, opts), {
  message: (title: ReactNode, opts?: ToastOptions) => push("default", title, opts),
  success: (title: ReactNode, opts?: ToastOptions) => push("success", title, opts),
  error: (title: ReactNode, opts?: ToastOptions) => push("error", title, opts),
  info: (title: ReactNode, opts?: ToastOptions) => push("info", title, opts),
  warning: (title: ReactNode, opts?: ToastOptions) => push("warning", title, opts),
  loading: (title: ReactNode, opts?: ToastOptions) => push("loading", title, opts),
  celebrate: (title: ReactNode, opts?: ToastOptions) => push("celebrate", title, opts),
  dismiss: (id?: string | number) => {
    listeners.forEach((l) => l(null, id));
    sonner.dismiss(id);
  },
});

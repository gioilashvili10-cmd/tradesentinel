const note = (kind: string) => (message: string) => ((globalThis as any).__toasts ??= []).push(`${kind}: ${message}`);
export const toast = Object.assign(note("info"), { error: note("error"), success: note("success") });

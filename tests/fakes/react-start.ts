// A server function called directly. The signed-in user is taken from the calling device (or `globalThis.__caller`).
declare const __DEVICE: string;
export function createServerFn(_opts?: unknown) {
  let validator: any;
  const chain = {
    middleware: () => chain,
    inputValidator: (v: any) => ((validator = v), chain),
    handler: (fn: any) => async (arg?: { data?: unknown }) => {
      const g = globalThis as any;
      const userId = typeof __DEVICE === "string" ? g.__devices[__DEVICE].uid : g.__caller;
      if (!userId) throw new Error("Unauthorized");
      const data = validator ? (typeof validator === "function" ? validator(arg?.data) : validator.parse(arg?.data)) : arg?.data;
      return fn({ data, context: { userId } });
    },
  };
  return chain;
}

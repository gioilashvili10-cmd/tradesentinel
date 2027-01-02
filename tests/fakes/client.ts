// The browser's Supabase client: acts as whoever is signed in on this device.
import { client } from "./backend";
declare const __DEVICE: string;
const device = () => (typeof __DEVICE === "string" ? (globalThis as any).__devices[__DEVICE] : undefined);
export const supabase = client(() => device()?.uid ?? null) as any;

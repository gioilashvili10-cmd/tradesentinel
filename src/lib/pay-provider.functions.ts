import { createServerFn } from "@tanstack/react-start";
import { creemOn } from "@/lib/creem.server";

export type PayProvider = { name: "Creem" | "Whop"; url: string; host: string };

export const WHOP: PayProvider = { name: "Whop", url: "https://whop.com", host: "whop.com" };
const CREEM: PayProvider = { name: "Creem", url: "https://www.creem.io", host: "creem.io" };

/** Who takes new payments right now: the legal pages and the landing name them. */
export const getPayProvider = createServerFn({ method: "GET" }).handler(async () => (creemOn() ? CREEM : WHOP));

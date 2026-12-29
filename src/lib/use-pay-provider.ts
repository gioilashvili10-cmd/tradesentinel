import { getRouteApi } from "@tanstack/react-router";
import { WHOP, type PayProvider } from "@/lib/pay-provider.functions";

const root = getRouteApi("__root__");

/** The payment provider, as the root loader read it on the server. */
export function usePayProvider(): PayProvider {
  return (root.useLoaderData() as PayProvider | undefined) ?? WHOP;
}

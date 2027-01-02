// createClient as the server uses it: with the publishable key, plus the caller's token in a header.
import { client } from "./backend";
export function createClient(_url: string, _key: string, opts?: any) {
  const header: string | undefined = opts?.global?.headers?.Authorization;
  const uid = header?.startsWith("Bearer token:") ? header.slice("Bearer token:".length) : null;
  return client(() => uid) as any;
}

import { resolvePaddlePrice } from "@/utils/payments.functions";

const clientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;

declare global {
  interface Window {
    Paddle: any;
  }
}

export function getPaddleEnvironment(): "sandbox" | "live" {
  return clientToken?.startsWith("test_") ? "sandbox" : "live";
}

let paddleInitialized = false;
let paddleLoadPromise: Promise<void> | null = null;

type PaddleEventCallback = (event: any) => void;

export async function initializePaddle(eventCallback?: PaddleEventCallback) {
  if (paddleInitialized) {
    if (eventCallback && window.Paddle?.Update) {
      window.Paddle.Update({ eventCallback });
    }
    return;
  }
  if (!clientToken) throw new Error("VITE_PAYMENTS_CLIENT_TOKEN is not set");
  if (typeof document === "undefined") throw new Error("Checkout can only load in the browser");

  if (paddleLoadPromise) {
    await paddleLoadPromise;
    if (eventCallback && window.Paddle?.Update) {
      window.Paddle.Update({ eventCallback });
    }
    return;
  }

  paddleLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://cdn.paddle.com/paddle/v2/paddle.js"]');
    const timeout = window.setTimeout(() => {
      paddleLoadPromise = null;
      reject(new Error("Checkout took too long to load. Please try again."));
    }, 15000);

    const init = () => {
      try {
        if (!window.Paddle) throw new Error("Checkout script did not load correctly.");
        const paddleJsEnv = getPaddleEnvironment() === "sandbox" ? "sandbox" : "production";
        window.Paddle.Environment.set(paddleJsEnv);
        window.Paddle.Initialize({
          token: clientToken,
          eventCallback,
          checkout: {
            settings: {
              displayMode: "overlay",
              theme: "dark",
              variant: "one-page",
              allowLogout: false,
            },
          },
        });
        paddleInitialized = true;
        window.clearTimeout(timeout);
        resolve();
      } catch (error) {
        paddleLoadPromise = null;
        window.clearTimeout(timeout);
        reject(error);
      }
    };

    if (existing && window.Paddle) return init();
    const script = existing ?? document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = init;
    script.onerror = () => {
      paddleLoadPromise = null;
      window.clearTimeout(timeout);
      reject(new Error("Checkout could not be loaded. Check your connection and try again."));
    };
    if (!existing) document.head.appendChild(script);
  });

  return paddleLoadPromise;
}

export async function getPaddlePriceId(priceId: string): Promise<string> {
  const environment = getPaddleEnvironment();
  return resolvePaddlePrice({ data: { priceId, environment } });
}

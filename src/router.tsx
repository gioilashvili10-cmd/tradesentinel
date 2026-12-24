import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePendingScreen } from "./components/RoutePendingScreen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadDelay: 30,
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: RoutePendingScreen,
    // the page you are on stays up until the next one is ready (a thin bar shows it is coming); a loading screen only
    // takes over when something is really stuck, and then stays long enough not to blink
    defaultPendingMs: 1500,
    defaultPendingMinMs: 400,
  });

  return router;
};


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
    defaultPendingMs: 220, // a quick page change never flashes a loader; only a slow one shows it
    defaultPendingMinMs: 0,
  });

  return router;
};


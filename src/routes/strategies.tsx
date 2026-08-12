import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/strategies")({
  component: () => <div className="p-8 text-foreground">Strategies page placeholder</div>,
  head: () => ({
    meta: [
      { title: "Strategy Playbook — Trade Sentinel" },
      { name: "description", content: "Save, analyze, and one-click log your proven setups." },
      { property: "og:title", content: "Strategy Playbook — Trade Sentinel" },
      { property: "og:description", content: "Save, analyze, and one-click log your proven setups." },
      { property: "og:type", content: "website" },
    ],
  }),
});

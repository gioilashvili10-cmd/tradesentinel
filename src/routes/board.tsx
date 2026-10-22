import { createFileRoute } from "@tanstack/react-router";
import { DrawBoard } from "@/components/board/DrawBoard";

export const Route = createFileRoute("/board")({
  head: () => ({
    meta: [
      { title: "Whiteboard — Trade Sentinel" },
      {
        name: "description",
        content: "An infinite whiteboard for sketching trade ideas, levels and chart screenshots.",
      },
    ],
  }),
  component: BoardPage,
});

function BoardPage() {
  return <DrawBoard />;
}

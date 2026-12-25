import type { ReactNode } from "react";
import { BarChart3, Heart, MessageCircle, Repeat2, Share } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";

/**
 * Preview mocks for the share dialog: the live card shown inside a short post and inside a story. Purely decorative, nothing is
 * posted anywhere; the exported PNG / MP4 is always the card on its own.
 */
type FrameProps = {
  /** the outer box is measured by the dialog to size the card */
  panelRef: (el: HTMLDivElement | null) => void;
  /** the card's width on screen, so the frame hugs it */
  cardW: number;
  children: ReactNode;
};

function Avatar() {
  return (
    <span className="dc-avatar dc-avatar-realm sf-avatar">
      <LogoMark tone="dark" size={22} />
    </span>
  );
}

export function PostFrame({ panelRef, cardW, caption, children }: FrameProps & { caption: string }) {
  return (
    <div ref={panelRef} className="sf-box">
      <div className="sf-post" style={{ width: cardW + 96 }} aria-hidden>
        <Avatar />
        <div className="sf-body">
          <div className="sf-meta">
            <b>Realm</b>
            <span>@realm · now</span>
          </div>
          <div className="sf-text">{caption}</div>
          <div className="sf-media">{children}</div>
          <div className="sf-actions">
            <MessageCircle />
            <Repeat2 />
            <Heart />
            <BarChart3 />
            <Share />
          </div>
        </div>
      </div>
    </div>
  );
}

export function StoryFrame({ panelRef, cardW, children }: FrameProps) {
  return (
    <div ref={panelRef} className="sf-box">
      <div className="sf-story" style={{ width: cardW + 24 }} aria-hidden>
        <div className="sf-progress">
          <i data-done />
          <i />
          <i />
        </div>
        <div className="sf-story-head">
          <Avatar />
          <b>Realm</b>
          <span>now</span>
        </div>
        <div className="sf-media">{children}</div>
        <div className="sf-reply">Send message</div>
      </div>
    </div>
  );
}

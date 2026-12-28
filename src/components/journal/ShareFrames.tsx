import { useEffect, useState, type ReactNode } from "react";
import { BadgeCheck, BarChart3, Bookmark, Eye, Heart, MessageCircle, Repeat2, Send, Share } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";

/**
 * Preview mocks for the share dialog: the live card shown inside a post (with replies and counts) and inside a story. Purely
 * decorative and labelled as a sample: nothing is posted anywhere, and the exported PNG / MP4 is always the card on its own.
 */
type FrameProps = {
  /** the outer box is measured by the dialog to size the card */
  panelRef: (el: HTMLDivElement | null) => void;
  /** the card's width on screen, so the frame hugs it */
  cardW: number;
  children: ReactNode;
};

export type PostTone = "win" | "loss" | "flat";

/** The made-up numbers of the sample post. */
const STATS = { views: 159_000, likes: 4_800, reposts: 612, replies: 248, saves: 1_300 };

const CAPTIONS: Record<PostTone, string> = {
  win: "Green day. Followed the plan, took what the market gave. ✅",
  loss: "Red day. Logged it, reviewed it, back tomorrow. 📓",
  flat: "Break-even. Risk managed, capital intact. On to the next. ⚖️",
};

type Reply = { name: string; color: string; text: string; likes: number; own?: boolean };
const REPLIES: Record<PostTone, Reply[]> = {
  win: [
    { name: "kairo", color: "#d9822b", text: "clean execution 🔥", likes: 212 },
    { name: "mav", color: "#4752c4", text: "what's the setup here? ORB?", likes: 87 },
    { name: "Realm", color: "#fff", text: "yep, waited for the retest 🎯", likes: 164, own: true },
    { name: "ryn", color: "#1f7a45", text: "that card is insane, what journal is it?", likes: 96 },
    { name: "zeno", color: "#c2488a", text: "consistency > size. W", likes: 58 },
    { name: "okto", color: "#0e7c86", text: "need days like this 😭", likes: 41 },
  ],
  loss: [
    { name: "kairo", color: "#d9822b", text: "respect for posting the red ones 🫡", likes: 236 },
    { name: "mav", color: "#4752c4", text: "what happened, chased the entry?", likes: 64 },
    { name: "Realm", color: "#fff", text: "stopped at max loss. that's the win today.", likes: 301, own: true },
    { name: "ryn", color: "#1f7a45", text: "the journal is the edge, keep going", likes: 119 },
    { name: "zeno", color: "#c2488a", text: "small loss = still in the game 💪", likes: 72 },
    { name: "okto", color: "#0e7c86", text: "card looks clean even in red 😅", likes: 45 },
  ],
  flat: [
    { name: "kairo", color: "#d9822b", text: "BE is not a loss 🤝", likes: 143 },
    { name: "mav", color: "#4752c4", text: "moved the stop to entry? smart", likes: 77 },
    { name: "Realm", color: "#fff", text: "yep, protected it once it moved. ⚖️", likes: 98, own: true },
    { name: "ryn", color: "#1f7a45", text: "I would've turned that into a red one 😅", likes: 66 },
    { name: "zeno", color: "#c2488a", text: "that card is insane, what journal is it?", likes: 39 },
  ],
};

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, "")}K` : String(Math.round(n)));

/** A number that runs up to its value when the preview opens. */
function CountUp({ to }: { to: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1600);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{short(v)}</>;
}

function Avatar() {
  return (
    <span className="dc-avatar dc-avatar-realm sf-avatar">
      <LogoMark tone="dark" size={22} />
    </span>
  );
}

export function PostFrame({ panelRef, cardW, side, tone, tags, children }: FrameProps & { side: boolean; tone: PostTone; tags: string }) {
  const [now] = useState(() => new Date());
  const author = (
    <div className="sf-author">
      <Avatar />
      <div className="sf-who">
        <b>
          Realm <BadgeCheck className="sf-check" />
        </b>
        <span>@realm</span>
      </div>
      <span className="sf-sample">Sample preview</span>
    </div>
  );
  const media = <div className="sf-media">{children}</div>;
  return (
    <div ref={panelRef} className="sf-box">
      <div className="sf-post" data-side={side || undefined} style={side ? undefined : { width: Math.max(cardW + 32, 320) }} aria-hidden>
        {side && <div className="sf-stage">{media}</div>}
        <div className="sf-talk">
          {author}
          <div className="sf-text">
            {CAPTIONS[tone]} <em>{tags}</em>
          </div>
          {!side && media}
          <div className="sf-when">
            {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · {now.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ·{" "}
            <b>
              <CountUp to={STATS.views} />
            </b>{" "}
            Views
          </div>
          <div className="sf-actions">
            <span>
              <MessageCircle /> <CountUp to={STATS.replies} />
            </span>
            <span>
              <Repeat2 /> <CountUp to={STATS.reposts} />
            </span>
            <span data-liked>
              <Heart /> <CountUp to={STATS.likes} />
            </span>
            <span>
              <Bookmark /> <CountUp to={STATS.saves} />
            </span>
            <span>
              <Share />
            </span>
          </div>
          <div className="sf-replies">
            {REPLIES[tone].map((r, i) => (
              <div key={r.name} className="sf-reply-row" style={{ animationDelay: `${0.35 + i * 0.32}s` }}>
                {r.own ? (
                  <Avatar />
                ) : (
                  <span className="sf-face" style={{ background: r.color }}>
                    {r.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div>
                  <div className="sf-reply-who">
                    <b>{r.name}</b>
                    {r.own && <BadgeCheck className="sf-check" />}
                    <span>{i * 3 + 2}m</span>
                  </div>
                  <p>{r.text}</p>
                  <div className="sf-reply-stats">
                    <span>
                      <MessageCircle />
                    </span>
                    <span>
                      <Heart /> {r.likes}
                    </span>
                    <span>
                      <BarChart3 /> {short(r.likes * 37)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const FLOATERS = ["❤️", "🔥", "💯", "❤️", "👏", "🚀", "❤️"];

export function StoryFrame({ panelRef, cardW, children }: FrameProps) {
  return (
    <div ref={panelRef} className="sf-box">
      <div className="sf-story" style={{ width: cardW + 24 }} aria-hidden>
        <div className="sf-progress">
          <i data-done />
          <i data-live />
          <i />
        </div>
        <div className="sf-story-head">
          <Avatar />
          <b>Realm</b>
          <span>now</span>
          <span className="sf-views">
            <Eye /> <CountUp to={STATS.views} />
          </span>
        </div>
        <div className="sf-media">
          {children}
          <div className="sf-floaters">
            {FLOATERS.map((f, i) => (
              <i key={i} style={{ animationDelay: `${i * 0.55}s`, right: `${8 + ((i * 29) % 46)}px` }}>
                {f}
              </i>
            ))}
          </div>
        </div>
        <div className="sf-send">
          <span>Send message</span>
          <Heart />
          <Send />
        </div>
      </div>
    </div>
  );
}

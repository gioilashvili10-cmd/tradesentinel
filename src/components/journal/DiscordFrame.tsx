import { useMemo, type ReactNode } from "react";
import { LogoMark } from "@/components/LogoMark";
import type { PostTone } from "@/components/journal/ShareFrames";

/**
 * A mock Discord channel for the share preview: the person's post (the live card as the attachment) with a few reactions, and replies
 * from other members underneath. Purely decorative; the card itself is the real canvas passed in as children.
 */
/* a win, a loss and a break-even each get their own room talk */
const CHAT: Record<PostTone, { channel: string; replies: string[]; reacts: Array<[string, number]> }> = {
  win: { channel: "wins", replies: ["Tuff 🔥", "yoo which journal is that?", "bro is cooking 👀", "W 💰"], reacts: [["🔥", 12], ["👀", 4], ["💯", 3]] },
  loss: { channel: "journal", replies: ["respect for posting the L 🫡", "yoo which journal is that? looks clean", "happens to everyone, you'll bounce back", "next one is yours 💪"], reacts: [["🫡", 6], ["💪", 4], ["❤️", 2]] },
  flat: { channel: "journal", replies: ["BE is not a loss 🤝", "moved the stop to entry? smart", "capital safe, on to the next ⚖️", "yoo which journal is that?"], reacts: [["🤝", 5], ["⚖️", 3], ["👍", 2]] },
};
const MEMBERS = [
  { name: "kairo", color: "#f0b232", bg: "linear-gradient(135deg,#f6c453,#d9822b)" },
  { name: "mav", color: "#7983f5", bg: "linear-gradient(135deg,#7983f5,#4752c4)" },
  { name: "ryn", color: "#3ba55d", bg: "linear-gradient(135deg,#4cc577,#1f7a45)" },
  { name: "zeno", color: "#eb6fb0", bg: "linear-gradient(135deg,#f08cc0,#c2488a)" },
];

function Avatar({ name, url, bg, size = 40 }: { name: string; url?: string | null; bg?: string; size?: number }) {
  return url ? (
    <img src={url} alt="" className="dc-avatar" style={{ width: size, height: size }} referrerPolicy="no-referrer" />
  ) : (
    <span className="dc-avatar dc-avatar-letter" style={{ width: size, height: size, background: bg ?? "linear-gradient(135deg,#9aa0ad,#5b6070)", fontSize: size * 0.42 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The post comes from the Realm account: round white avatar with the original black brand mark. */
const POSTER = "Realm";
function RealmAvatar({ size = 40 }: { size?: number }) {
  return (
    <span className="dc-avatar dc-avatar-realm" style={{ width: size, height: size }}>
      <LogoMark tone="dark" size={Math.round(size * 0.62)} />
    </span>
  );
}

export function DiscordFrame({
  tone,
  panelRef,
  children,
}: {
  tone: PostTone;
  /** the panel is measured by the dialog to size the card */
  panelRef: (el: HTMLDivElement | null) => void;
  children: ReactNode;
}) {
  const time = useMemo(() => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), []);
  const { channel, replies, reacts } = CHAT[tone];
  return (
    <div ref={panelRef} className="dc-panel lg:absolute lg:inset-0" aria-hidden>
      <div className="dc-head">
        <span className="dc-hash">#</span>
        <span>{channel}</span>
      </div>
      <div className="dc-scroll">
        <div className="dc-msg">
          <RealmAvatar />
          <div className="dc-body">
            <div className="dc-meta">
              <span className="dc-name dc-nitro" data-text={POSTER}>{POSTER}</span>
              <time>Today at {time}</time>
            </div>
            <div className="dc-attach">{children}</div>
            <div className="dc-reacts">
              {reacts.map(([e, n]) => (
                <span key={e} className="dc-react">
                  <span>{e}</span>
                  <b>{n}</b>
                </span>
              ))}
            </div>
          </div>
        </div>
        {replies.map((text, i) => {
          const m = MEMBERS[i % MEMBERS.length];
          return (
            <div key={i} className="dc-msg dc-reply">
              <div className="dc-ref">
                <RealmAvatar size={16} />
                <span className="dc-ref-name">@{POSTER}</span>
                <span className="dc-ref-text">Click to see attachment 🖼️</span>
              </div>
              <Avatar name={m.name} bg={m.bg} />
              <div className="dc-body">
                <div className="dc-meta">
                  <span className="dc-name" style={{ color: m.color }}>{m.name}</span>
                  <time>Today at {time}</time>
                </div>
                <div className="dc-text">{text}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

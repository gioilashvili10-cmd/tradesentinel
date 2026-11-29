import { memo, type ElementType } from "react";

/**
 * Text that is already split into words and letters, so it can be animated (see landing-motion.ts, which looks for `.lp-kin`).
 * Each word sits in a clipping mask and each letter is its own inline-block, so letters can rise out of the mask.
 * The split is plain React (nothing rewrites the DOM afterwards), and the full sentence stays available to screen readers.
 */
function Words({ text }: { text: string }) {
  const words = text.split(" ").filter(Boolean);
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          <span className="kw" aria-hidden>
            {Array.from(w).map((ch, k) => (
              <span key={k} className="kc">{ch}</span>
            ))}
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}

type Props = { as?: ElementType; className?: string; text: string; em?: string };

/** `text` is set in the normal style, `em` (optional) follows in the italic accent. */
export const Kinetic = memo(function Kinetic({ as: Tag = "span", className = "", text, em }: Props) {
  return (
    <Tag className={`lp-kin ${className}`} aria-label={em ? `${text} ${em}` : text}>
      <Words text={text} />
      {em ? (
        <>
          {" "}
          <em><Words text={em} /></em>
        </>
      ) : null}
    </Tag>
  );
});

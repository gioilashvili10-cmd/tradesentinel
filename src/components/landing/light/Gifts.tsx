/**
 * Presents for the Realm Elite card (the card must be `position: relative`): a pile along its foot and one resting on
 * its top corner. Like the garland, they are pictures rendered ahead of time, so they cost the visitor's computer
 * nothing to build. The card keeps its lower part free for the pile (`.es-plan.is-elite` in light.css).
 */
export function Gifts() {
  return (
    <div aria-hidden className="es-gifts">
      <img className="es-gifts-corner" src="/landing/gifts/corner.webp" width={419} height={280} alt="" draggable={false} loading="lazy" decoding="async" />
      <img className="es-gifts-pile" src="/landing/gifts/pile.webp" width={1353} height={475} alt="" draggable={false} loading="lazy" decoding="async" />
    </div>
  );
}

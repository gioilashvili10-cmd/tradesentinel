import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BioView } from "@/components/bio/BioView";
import { bumpBioView, cleanHandle, fetchBioSignedIn, fetchPublicBio, type PublicBio } from "@/lib/bio";

/** tradesentinel.co/@handle — the public Links page. No account needed to open it. */
export const Route = createFileRoute("/@{$handle}")({
  loader: async ({ params }) => ({ bio: await fetchPublicBio(params.handle) }),
  head: ({ params, loaderData }) => {
    const bio = loaderData?.bio;
    const title = bio ? `${bio.data.name || bio.handle} (@${bio.handle}) — Realm` : `@${cleanHandle(params.handle)} — Realm`;
    const description = bio?.data.bio || "A trader's links page on Realm.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        ...(bio?.data.avatar ? [{ property: "og:image", content: bio.data.avatar }, { name: "twitter:card", content: "summary" }] : []),
      ],
    };
  },
  component: PublicBioPage,
});

function PublicBioPage() {
  const { handle } = Route.useParams();
  const { bio: fromServer } = Route.useLoaderData();
  const [bio, setBio] = useState<PublicBio | null>(fromServer);
  const [looked, setLooked] = useState(!!fromServer);

  useEffect(() => {
    let live = true;
    setBio(fromServer);
    setLooked(!!fromServer);
    // nothing public: this may be the owner looking at their own draft
    if (!fromServer) {
      void fetchBioSignedIn(handle).then((b) => {
        if (!live) return;
        setBio(b);
        setLooked(true);
      });
    } else if (fromServer.published) {
      void bumpBioView(fromServer.handle);
    }
    return () => { live = false; };
  }, [handle, fromServer]);

  if (bio) return <BioView data={bio.data} handle={bio.handle} stats={bio.stats} views={bio.views} />;

  return (
    <div className="grid min-h-screen place-items-center bg-background px-6 text-center text-foreground">
      {looked ? (
        <div>
          <h1 className="text-3xl font-bold">@{cleanHandle(handle)}</h1>
          <p className="mt-3 text-muted-foreground">There is no page here yet.</p>
          <Link to="/" className="mt-6 inline-block underline underline-offset-4">Go to Realm</Link>
        </div>
      ) : (
        <p className="late-in text-muted-foreground">Loading…</p>
      )}
    </div>
  );
}

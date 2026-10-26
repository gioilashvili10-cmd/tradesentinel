import { BlurBackdrop, BrandLoader } from "./BrandLoader";

export function RoutePendingScreen() {
  return (
    <BlurBackdrop className="min-h-[60vh] w-full">
      <BrandLoader />
    </BlurBackdrop>
  );
}

import { BlurBackdrop, BrandLoader } from "./BrandLoader";

export function RoutePendingScreen() {
  return (
    <BlurBackdrop className="relative min-h-[60vh] w-full">
      <BrandLoader />
    </BlurBackdrop>
  );
}

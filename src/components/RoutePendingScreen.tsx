import { BrandLoader } from "./BrandLoader";

export function RoutePendingScreen() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center" aria-busy="true">
      <BrandLoader size={48} label="Loading" />
    </div>
  );
}

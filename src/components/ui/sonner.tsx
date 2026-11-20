import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      // notifications drop from the island: top centre, just below the 34px pill (which sits 8px from the top)
      position="top-center"
      offset={{ top: 52, left: 12, right: 12, bottom: 12 }}
      mobileOffset={{ top: 52, left: 12, right: 12, bottom: 12 }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background/85 group-[.toaster]:backdrop-blur-xl group-[.toaster]:rounded-[22px] group-[.toaster]:text-foreground group-[.toaster]:border-border/60 group-[.toaster]:shadow-[0_18px_44px_-16px_rgba(0,0,0,0.9)] group-[.toaster]:py-2.5 group-[.toaster]:text-[13px]",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

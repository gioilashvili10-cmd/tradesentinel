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
          toast: "island-toast",
          title: "island-toast-title",
          description: "island-toast-desc",
          actionButton: "island-toast-action",
          cancelButton: "island-toast-cancel",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

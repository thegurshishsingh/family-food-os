import { useState } from "react";
import { CreditCard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getStripeEnvironment } from "@/lib/stripe";
import { useToast } from "@/hooks/use-toast";
import { Button, type ButtonProps } from "@/components/ui/button";

interface ManageBillingButtonProps extends Pick<ButtonProps, "variant" | "size" | "className"> {
  label?: string;
}

export function ManageBillingButton({ label = "Manage billing", ...buttonProps }: ManageBillingButtonProps) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const openPortal = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-portal-session", {
        body: {
          environment: getStripeEnvironment(),
          returnUrl: `${window.location.origin}/settings#billing`,
        },
      });
      if (error || !data?.url) throw error ?? new Error(data?.error || "Could not open billing");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Could not open billing",
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button {...buttonProps} onClick={() => void openPortal()} disabled={loading} className={buttonProps.className}>
      <CreditCard className="mr-2 h-4 w-4" />
      {loading ? "Opening…" : label}
    </Button>
  );
}

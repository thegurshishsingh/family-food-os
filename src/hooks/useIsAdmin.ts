import { useEffect, useState } from "react";
import { fetchIsCurrentUserAdmin } from "@/lib/currentUserAdmin";
import { useAuth } from "@/hooks/useAuth";

export const useIsAdmin = () => {
  const { user, loading: authLoading } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!user) {
        if (active) {
          setIsAdmin(false);
          setLoading(false);
        }
        return;
      }
      const admin = await fetchIsCurrentUserAdmin(user.id).catch(() => false);
      if (active) {
        setIsAdmin(admin);
        setLoading(false);
      }
    };
    if (!authLoading) {
      setLoading(true);
      check();
    }
    return () => {
      active = false;
    };
  }, [user, authLoading]);

  return { isAdmin, loading: loading || authLoading };
};

import { Navigate, useLocation } from "react-router-dom";
import { SIGNUP_OPEN, realWeekProjectRedirect } from "@/config/launch";
import TheRealWeekProject from "./TheRealWeekProject";

export default function RealWeekProjectRoute({ open = SIGNUP_OPEN }: { open?: boolean }) {
  const { search } = useLocation();
  const target = realWeekProjectRedirect(open, search);
  return target ? <Navigate to={target} replace /> : <TheRealWeekProject />;
}

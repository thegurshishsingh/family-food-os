import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { studyChannelTarget } from "@/config/study-channels";

export default function StudyChannelRedirect() {
  const { code = "" } = useParams();
  const [params] = useSearchParams();
  return <Navigate to={studyChannelTarget(code, params.get("g"))} replace />;
}
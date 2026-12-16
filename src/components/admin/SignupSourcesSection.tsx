import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function SignupSourcesSection() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-signup-sources"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_admin_signup_sources");
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Card>
      <CardHeader><CardTitle className="font-serif text-lg">Sign-ups by source</CardTitle></CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading sign-ups…</p> : error ? (
          <div className="space-y-2" role="alert">
            <p className="text-sm text-destructive">We couldn't load sign-ups by source.</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>Try again</Button>
          </div>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No new accounts recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Source</th>
                  <th className="py-2 pr-4 font-medium">Medium</th>
                  <th className="py-2 pr-4 font-medium">Campaign</th>
                  <th className="py-2 text-right font-medium">Accounts</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={`${row.source}|${row.medium}|${row.campaign}`} className="border-t border-border/60">
                    <td className="py-2 pr-4 text-foreground">{row.source}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{row.medium}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{row.campaign}</td>
                    <td className="py-2 text-right font-medium text-foreground">{row.signups}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useHousehold } from "@/hooks/useHousehold";
import AppLayout from "@/components/AppLayout";
import PageHeader from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShoppingCart, Share2, Printer, ArrowLeftRight } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { GroceriesSkeleton } from "@/components/PageSkeletons";

type GroceryItem = {
  id: string;
  category: string;
  item_name: string;
  quantity: string | null;
  is_checked: boolean;
  is_staple: boolean;
  source: string;
};

const CATEGORY_ORDER = ["produce", "protein", "dairy", "pantry", "frozen", "snacks", "household"];
const CATEGORY_EMOJI: Record<string, string> = {
  produce: "🥬", protein: "🥩", dairy: "🧀", pantry: "🫙",
  frozen: "🧊", snacks: "🍿", household: "🧹",
};

const Groceries = () => {
  const { household, loading: hhLoading } = useHousehold();
  const { toast } = useToast();
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [planId, setPlanId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (hhLoading) return;
    if (!household) {
      setLoading(false);
      return;
    }
    loadGroceries();
  }, [household, hhLoading]);

  const loadGroceries = async () => {
    if (!household) return;
    const { data: plans } = await supabase
      .from("weekly_plans")
      .select("id")
      .eq("household_id", household.id)
      .order("week_start", { ascending: false })
      .limit(1);

    if (plans && plans.length > 0) {
      setPlanId(plans[0].id);
      const { data: groceries } = await supabase
        .from("grocery_items")
        .select("*")
        .eq("plan_id", plans[0].id)
        .order("category")
        .order("item_name");
      if (groceries) setItems(groceries as GroceryItem[]);
    }
    setLoading(false);
  };

  const toggleCheck = async (item: GroceryItem) => {
    const { error } = await supabase
      .from("grocery_items")
      .update({ is_checked: !item.is_checked })
      .eq("id", item.id);
    if (!error) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, is_checked: !i.is_checked } : i)));
    }
  };

  const groupedByCategory = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    items: items.filter((i) => i.category === cat),
  })).filter((g) => g.items.length > 0);

  const checkedCount = items.filter((i) => i.is_checked).length;

  const buildPlainTextList = () => {
    const lines: string[] = ["Grocery List", ""];
    for (const group of groupedByCategory) {
      lines.push(group.category.toUpperCase());
      for (const item of group.items) {
        const mark = item.is_checked ? "[x]" : "[ ]";
        const qty = item.quantity ? ` — ${item.quantity}` : "";
        lines.push(`${mark} ${item.item_name}${qty}`);
      }
      lines.push("");
    }
    return lines.join("\n").trim();
  };

  const handleExport = async () => {
    if (items.length === 0) return;
    const text = buildPlainTextList();
    const isTouch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);
    if (isTouch && typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: "Grocery List", text });
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Grocery list copied!", description: "Grouped by aisle and ready to paste." });
    } catch {
      toast({ variant: "destructive", title: "Could not copy list", description: "Try Print instead." });
    }
  };

  const handlePrint = () => {
    if (items.length === 0) return;
    const text = buildPlainTextList();
    const escapeHtml = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const printWin = window.open("", "_blank");
    if (!printWin) return;
    printWin.document.write(
      `<html><head><title>Grocery List</title><style>body{font-family:system-ui,sans-serif;max-width:600px;margin:32px auto;padding:0 20px;line-height:1.6}pre{white-space:pre-wrap;font-family:inherit;font-size:14px}</style></head><body><pre>${escapeHtml(text)}</pre></body></html>`,
    );
    printWin.document.close();
    printWin.print();
  };

  if (loading || hhLoading) {
    return <GroceriesSkeleton />;
  }

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto">
        <PageHeader
          eyebrow="One trip, nothing forgotten"
          icon={ShoppingCart}
          title="Grocery List"
          subtitle={items.length > 0 ? `${checkedCount}/${items.length} items checked` : "No groceries yet"}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-xl"
                disabled={items.length === 0}
                onClick={handleExport}
              >
                <Share2 className="w-4 h-4" /> Export
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-xl"
                disabled={items.length === 0}
                onClick={handlePrint}
              >
                <Printer className="w-4 h-4" /> Print
              </Button>
              {items.length === 0 && (
                <span className="text-xs text-muted-foreground">Generate a plan first to export.</span>
              )}
            </div>
          }
        />


        {items.length === 0 ? (
          <Card className="py-16 text-center glass-card border-border/40 rounded-2xl">
            <CardContent>
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-sky/15 to-primary/10 mb-4">
                <ShoppingCart className="w-7 h-7 text-primary" />
              </div>
              <h2 className="text-xl font-serif font-semibold mb-2">No groceries yet</h2>
              <p className="text-muted-foreground max-w-md mx-auto">
                Generate a weekly plan first — your grocery list will appear here automatically.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {groupedByCategory.map((group) => (
              <Card key={group.category} className="glass-card border-border/40 rounded-2xl overflow-hidden">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg font-serif capitalize">
                    <span>{CATEGORY_EMOJI[group.category] || "📦"}</span>
                    {group.category}
                    <Badge variant="secondary" className="text-xs ml-auto">{group.items.length}</Badge>
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-1">
                  {group.items.map((item) => (
                    <label
                      key={item.id}
                      className={`flex items-center gap-3 p-2.5 rounded-lg cursor-pointer hover:bg-muted/50 transition-colors ${
                        item.is_checked ? "opacity-50" : ""
                      }`}
                    >
                      <Checkbox
                        checked={item.is_checked}
                        onCheckedChange={() => toggleCheck(item)}
                      />
                      <span className={`flex-1 text-sm ${item.is_checked ? "line-through text-muted-foreground" : "text-foreground"}`}>
                        {item.item_name}
                      </span>
                      {item.quantity && (
                        <span className="text-xs text-muted-foreground">{item.quantity}</span>
                      )}
                      {item.source === "swap" && (
                        <Badge variant="outline" className="text-[10px] border-primary/40 text-primary gap-0.5">
                          <ArrowLeftRight className="w-2.5 h-2.5" /> swapped
                        </Badge>
                      )}
                      {item.is_staple && (
                        <Badge variant="outline" className="text-xs">staple</Badge>
                      )}
                    </label>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
};

export default Groceries;

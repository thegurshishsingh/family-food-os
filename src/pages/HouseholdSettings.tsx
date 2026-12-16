import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useHousehold, type HouseholdPreferences } from "@/hooks/useHousehold";
import AppLayout from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Save, Plus, X, CalendarDays } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import NotificationsCard from "@/components/NotificationsCard";
import { SettingsSkeleton } from "@/components/PageSkeletons";
import { updateWithSync } from "@/lib/offlineSync";
import { parseBudgetInput } from "@/lib/budget";
import { CHILD_AGE_BANDS, syncChildAgeBandSlots } from "@/lib/childAgeBands";
import { BillingSection } from "@/components/billing/BillingSection";

const CUISINES = ["Italian", "Mexican", "Chinese", "Japanese", "Indian", "Thai", "Mediterranean", "American", "Korean", "French", "Middle Eastern", "Vietnamese"];
const DIETARY = ["Vegetarian", "Vegan", "Gluten-free", "Dairy-free", "Keto", "Paleo", "Halal", "Kosher", "Low-sodium", "Nut-free"];
const ALLERGIES = ["Peanuts", "Tree nuts", "Milk", "Eggs", "Fish", "Shellfish", "Wheat", "Soy", "Sesame"];
const FOODS_TO_AVOID = ["Beef", "Pork", "Lamb", "Fish", "Shellfish", "Organ meats", "Tofu", "Mushrooms", "Spicy food", "Raw food"];
const HEALTH_GOALS = ["Balanced family eating", "Lose weight", "Gain weight", "Higher protein", "Maintain"];

const HouseholdSettings = () => {
  const { household, preferences, loading: hhLoading } = useHousehold();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  // Household
  const [name, setName] = useState("");
  const [numAdults, setNumAdults] = useState(2);
  const [numChildren, setNumChildren] = useState(0);
  const [childAgeBands, setChildAgeBands] = useState<string[]>([]);

  // Preferences
  const [cuisinesLiked, setCuisinesLiked] = useState<string[]>([]);
  const [cuisinesDisliked, setCuisinesDisliked] = useState<string[]>([]);
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergies, setAllergyList] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [cookingTolerance, setCookingTolerance] = useState("medium");
  const [takeoutFreq, setTakeoutFreq] = useState(1);
  const [groceryStore, setGroceryStore] = useState("");
  const [deliveryPref, setDeliveryPref] = useState("in-store");
  const [healthGoal, setHealthGoal] = useState("Balanced family eating");
  const [foodsToAvoid, setFoodsToAvoid] = useState<string[]>([]);

  // Saved meals
  const [savedMeals, setSavedMeals] = useState<{ id: string; meal_name: string; meal_description: string | null; include_in_plan: boolean; frequency: string }[]>([]);
  const [newMealName, setNewMealName] = useState("");
  const [newMealDesc, setNewMealDesc] = useState("");

  useEffect(() => {
    if (household) {
      setName(household.name);
      setNumAdults(household.num_adults);
      setNumChildren(household.num_children);
      setChildAgeBands(syncChildAgeBandSlots(household.child_age_bands || [], household.num_children));
    }
    if (preferences) {
      setCuisinesLiked(preferences.cuisines_liked || []);
      setCuisinesDisliked(preferences.cuisines_disliked || []);
      setDietary(preferences.dietary_preferences || []);
      setAllergyList(preferences.allergies || []);
      setFoodsToAvoid(preferences.foods_to_avoid || []);
      setBudget(preferences.weekly_grocery_budget != null ? String(preferences.weekly_grocery_budget) : "");
      setCookingTolerance(preferences.cooking_time_tolerance || "medium");
      setTakeoutFreq(preferences.preferred_takeout_frequency ?? 1);
      setGroceryStore(preferences.grocery_store || "");
      setDeliveryPref(preferences.delivery_preference || "in-store");
      setHealthGoal(preferences.health_goal || "Balanced family eating");
    }
    if (household) loadSavedMeals();
  }, [household, preferences]);

  const loadSavedMeals = async () => {
    if (!household) return;
    const { data } = await supabase
      .from("saved_meals")
      .select("id, meal_name, meal_description, include_in_plan, frequency")
      .eq("household_id", household.id)
      .order("created_at");
    if (data) setSavedMeals(data as any);
  };

  const addMeal = async () => {
    if (!household) return;
    const trimmed = newMealName.trim().slice(0, 200);
    if (!trimmed) return;
    const { data, error } = await supabase
      .from("saved_meals")
      .insert({ household_id: household.id, meal_name: trimmed, meal_description: newMealDesc.trim().slice(0, 500) || null })
      .select("id, meal_name, meal_description, include_in_plan, frequency")
      .single();
    if (!error && data) {
      setSavedMeals((prev) => [...prev, data as any]);
      setNewMealName("");
      setNewMealDesc("");
      toast({ title: "Meal added!" });
    } else {
      toast({ variant: "destructive", title: "Failed to add meal", description: error?.message });
    }
  };

  const removeMeal = async (id: string) => {
    const { error } = await supabase.from("saved_meals").delete().eq("id", id);
    if (!error) {
      setSavedMeals((prev) => prev.filter((m) => m.id !== id));
    } else {
      toast({ variant: "destructive", title: "Failed to remove meal", description: error.message });
    }
  };

  const updateMealPref = async (id: string, field: "include_in_plan" | "frequency", value: boolean | string) => {
    const { error } = await supabase.from("saved_meals").update({ [field]: value }).eq("id", id);
    if (!error) {
      setSavedMeals((prev) => prev.map((m) => m.id === id ? { ...m, [field]: value } : m));
    }
  };

  const toggleInList = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const handleSave = async () => {
    if (!household) return;
    setSaving(true);
    try {
      const cleanedAgeBands = childAgeBands.slice(0, numChildren).filter(Boolean);
      const hhRes = await updateWithSync(
        "households",
        { name, num_adults: numAdults, num_children: numChildren, child_age_bands: cleanedAgeBands },
        { id: household.id },
        "Household details",
      );
      if (hhRes.error && !hhRes.queued) throw hhRes.error;

      const prefRes = await updateWithSync(
        "household_preferences",
        {
          cuisines_liked: cuisinesLiked,
          cuisines_disliked: cuisinesDisliked,
          dietary_preferences: dietary,
          allergies,
          foods_to_avoid: foodsToAvoid,
          weekly_grocery_budget: parseBudgetInput(budget),
          cooking_time_tolerance: cookingTolerance,
          preferred_takeout_frequency: takeoutFreq,
          grocery_store: groceryStore || null,
          delivery_preference: deliveryPref,
          health_goal: healthGoal,
        },
        { household_id: household.id },
        "Household preferences",
      );
      if (prefRes.error && !prefRes.queued) throw prefRes.error;

      if (hhRes.queued || prefRes.queued) {
        toast({ title: "Saved offline", description: "Changes will sync when you're back online." });
      } else {
        toast({ title: "Settings saved!" });
      }
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error saving", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (hhLoading) {
    return <SettingsSkeleton />;
  }

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl md:text-3xl font-serif font-semibold text-foreground">Household settings</h1>
          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>

        <div className="space-y-6">
          <NotificationsCard />
          <BillingSection />

          {/* Family basics */}
          <Card>
            <CardHeader><CardTitle className="text-lg font-serif">Family basics</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-sm">
                <Label>Household name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
              </div>
              <div className="grid grid-cols-2 gap-4 max-w-sm">
                <div>
                  <Label>Adults</Label>
                  <div className="flex items-center gap-3 mt-1.5">
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setNumAdults(Math.max(1, numAdults - 1))}>−</Button>
                    <span className="text-lg font-medium w-8 text-center">{numAdults}</span>
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setNumAdults(numAdults + 1)}>+</Button>
                  </div>
                </div>
                <div>
                  <Label>Children</Label>
                  <div className="flex items-center gap-3 mt-1.5">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => {
                        const next = Math.max(0, numChildren - 1);
                        setNumChildren(next);
                        setChildAgeBands((prev) => syncChildAgeBandSlots(prev, next));
                      }}
                    >−</Button>
                    <span className="text-lg font-medium w-8 text-center">{numChildren}</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => {
                        const next = numChildren + 1;
                        setNumChildren(next);
                        setChildAgeBands((prev) => syncChildAgeBandSlots(prev, next));
                      }}
                    >+</Button>
                  </div>
                </div>
              </div>
              {numChildren > 0 && (
                <div className="space-y-3">
                  <div>
                    <Label>Children's ages</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Helps tailor textures, spice levels, and portions for each child.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {Array.from({ length: numChildren }).map((_, idx) => (
                      <div key={idx} className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Child {idx + 1}</Label>
                        <Select
                          value={childAgeBands[idx] || ""}
                          onValueChange={(val) => {
                            setChildAgeBands((prev) => {
                              const next = syncChildAgeBandSlots(prev, numChildren);
                              next[idx] = val;
                              return next;
                            });
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select age band" />
                          </SelectTrigger>
                          <SelectContent>
                            {CHILD_AGE_BANDS.map((band) => (
                              <SelectItem key={band} value={band}>{band}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Food preferences */}
          <Card>
            <CardHeader><CardTitle className="text-lg font-serif">Food preferences</CardTitle></CardHeader>
            <CardContent className="space-y-6">
              <div>
                <Label className="text-sm font-medium">Cuisines liked</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {CUISINES.map((c) => (
                    <button key={c} onClick={() => toggleInList(cuisinesLiked, c, setCuisinesLiked)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${cuisinesLiked.includes(c) ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium">Cuisines to avoid</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {CUISINES.map((c) => (
                    <button key={c} onClick={() => toggleInList(cuisinesDisliked, c, setCuisinesDisliked)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${cuisinesDisliked.includes(c) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium">Dietary preferences</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {DIETARY.map((d) => (
                    <button key={d} onClick={() => toggleInList(dietary, d, setDietary)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${dietary.includes(d) ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium">Allergies</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Select presets or add your own</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {ALLERGIES.map((a) => (
                    <button key={a} onClick={() => toggleInList(allergies, a, setAllergyList)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${allergies.includes(a) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {a}
                    </button>
                  ))}
                  {allergies.filter(a => !ALLERGIES.includes(a)).map((a) => (
                    <button key={a} onClick={() => setAllergyList(allergies.filter(x => x !== a))}
                      className="px-3 py-1.5 rounded-full text-xs border bg-destructive text-destructive-foreground border-destructive flex items-center gap-1">
                      ⚠️ {a} <X className="w-3 h-3" />
                    </button>
                  ))}
                  </div>
                  <div className="flex gap-2 mt-3 max-w-xs">
                    <Input
                      placeholder="Add custom allergy..."
                      maxLength={50}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const val = (e.target as HTMLInputElement).value.trim();
                          if (val && !allergies.includes(val)) {
                            setAllergyList([...allergies, val]);
                            (e.target as HTMLInputElement).value = "";
                          }
                        }
                      }}
                    />
                  </div>
                </div>
              <div>
                <Label className="text-sm font-medium">Foods to avoid</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Select presets or add your own</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {FOODS_TO_AVOID.map((f) => (
                    <button key={f} onClick={() => toggleInList(foodsToAvoid, f, setFoodsToAvoid)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${foodsToAvoid.includes(f) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      🚫 {f}
                    </button>
                  ))}
                  {foodsToAvoid.filter(f => !FOODS_TO_AVOID.includes(f)).map((f) => (
                    <button key={f} onClick={() => setFoodsToAvoid(foodsToAvoid.filter(x => x !== f))}
                      className="px-3 py-1.5 rounded-full text-xs border bg-destructive text-destructive-foreground border-destructive flex items-center gap-1">
                      🚫 {f} <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 mt-3 max-w-xs">
                  <Input
                    placeholder="Add custom food..."
                    maxLength={50}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const val = (e.target as HTMLInputElement).value.trim();
                        if (val && !foodsToAvoid.includes(val)) {
                          setFoodsToAvoid([...foodsToAvoid, val]);
                          (e.target as HTMLInputElement).value = "";
                        }
                      }
                    }}
                  />
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium">Health goal</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {HEALTH_GOALS.map((g) => (
                    <button key={g} onClick={() => setHealthGoal(g)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${healthGoal === g ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Logistics */}
          <Card>
            <CardHeader><CardTitle className="text-lg font-serif">Logistics</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-sm">
                <Label htmlFor="settings-budget">Weekly grocery budget ($)</Label>
                <Input
                  id="settings-budget"
                  type="text"
                  inputMode="decimal"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="e.g. 150"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label className="text-sm font-medium">Cooking time tolerance</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {[
                    { value: "minimal", label: "Minimal (15 min)" },
                    { value: "low", label: "Low (30 min)" },
                    { value: "medium", label: "Medium (45 min)" },
                    { value: "high", label: "High (60+ min)" },
                  ].map((t) => (
                    <button key={t.value} onClick={() => setCookingTolerance(t.value)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${cookingTolerance === t.value ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="max-w-sm">
                <Label>Preferred grocery store</Label>
                <Input value={groceryStore} onChange={(e) => setGroceryStore(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label className="text-sm font-medium">Grocery preference</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {[
                    { v: "in-store", l: "In-store shopping" },
                    { v: "delivery", l: "Delivery" },
                    { v: "pickup", l: "Curbside pickup" },
                  ].map((o) => (
                    <button key={o.v} onClick={() => setDeliveryPref(o.v)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${deliveryPref === o.v ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"}`}>
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium">Takeout nights per week: {takeoutFreq}</Label>
                <div className="flex items-center gap-3 mt-1.5">
                  <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setTakeoutFreq(Math.max(0, takeoutFreq - 1))}>−</Button>
                  <span className="text-lg font-medium w-8 text-center">{takeoutFreq}</span>
                  <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setTakeoutFreq(Math.min(7, takeoutFreq + 1))}>+</Button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">Changes apply to your next plan.</p>
            </CardContent>
          </Card>

          {/* Saved Meals */}
          <Card>
            <CardHeader><CardTitle className="text-lg font-serif">Saved meals</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Add meals your family loves. These will be prioritized when generating weekly plans.</p>
              <div className="flex flex-col sm:flex-row gap-2 max-w-md">
                <Input
                  value={newMealName}
                  onChange={(e) => setNewMealName(e.target.value)}
                  placeholder="Meal name"
                  maxLength={200}
                  onKeyDown={(e) => { if (e.key === "Enter") addMeal(); }}
                />
                <Input
                  value={newMealDesc}
                  onChange={(e) => setNewMealDesc(e.target.value)}
                  placeholder="Description (optional)"
                  maxLength={500}
                  onKeyDown={(e) => { if (e.key === "Enter") addMeal(); }}
                />
                <Button variant="outline" onClick={addMeal} disabled={!newMealName.trim()} className="gap-1.5 shrink-0">
                  <Plus className="w-4 h-4" /> Add
                </Button>
              </div>
              {savedMeals.length > 0 && (
                <div className="space-y-3">
                  {savedMeals.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl border border-border bg-background space-y-2">
                      <div className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm text-foreground truncate">{m.meal_name}</p>
                          {m.meal_description && <p className="text-xs text-muted-foreground truncate">{m.meal_description}</p>}
                        </div>
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => removeMeal(m.id)}>
                          <X className="w-3.5 h-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-4 flex-wrap">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={m.include_in_plan}
                            onCheckedChange={(checked) => updateMealPref(m.id, "include_in_plan", checked)}
                          />
                          <span className="text-xs text-muted-foreground">Include in plans</span>
                        </div>
                        {m.include_in_plan && (
                          <div className="flex items-center gap-2">
                            <CalendarDays className="w-3.5 h-3.5 text-muted-foreground" />
                            <Select value={m.frequency} onValueChange={(val) => updateMealPref(m.id, "frequency", val)}>
                              <SelectTrigger className="h-8 w-[160px] text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="every_week">Every week</SelectItem>
                                <SelectItem value="every_other_week">Every other week</SelectItem>
                                <SelectItem value="once_a_month">Once a month</SelectItem>
                                <SelectItem value="occasionally">Occasionally</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {savedMeals.length === 0 && (
                <p className="text-xs text-muted-foreground italic">No saved meals yet. Add some above!</p>
              )}
            </CardContent>
          </Card>

        </div>
      </div>
    </AppLayout>
  );
};

export default HouseholdSettings;

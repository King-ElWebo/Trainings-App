"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { CategoriesTab } from "@/components/nutrition/categories-tab";
import { DateNavigator } from "@/components/nutrition/date-navigator";
import { DiaryTab } from "@/components/nutrition/diary-tab";
import { MacroFinderDialog } from "@/components/nutrition/macro-finder-dialog";
import { MicrosTab } from "@/components/nutrition/micros-tab";
import { ProductsTab } from "@/components/nutrition/products-tab";
import { RecipesTab } from "@/components/nutrition/recipes-tab";
import { ShoppingTab } from "@/components/nutrition/shopping-tab";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTodayDate } from "@/lib/use-today";

export default function NutritionPage() {
  const today = useTodayDate();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const date = selectedDate ?? today;
  const [activeTab, setActiveTab] = useState<string>("diary");
  const [macroFinderOpen, setMacroFinderOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex-1">
          <DateNavigator
            date={date}
            onChangeDate={setSelectedDate}
            title="Ernährung"
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 gap-1.5 text-xs text-emerald-300"
          onClick={() => setMacroFinderOpen(true)}
        >
          <Sparkles className="size-3.5" />
          Rest-Makro-Finder
        </Button>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          if (typeof val === "string") setActiveTab(val);
        }}
      >
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 sm:grid-cols-6">
          <TabsTrigger value="diary" className="text-xs">
            Tagebuch
          </TabsTrigger>
          <TabsTrigger value="recipes" className="text-xs">
            Rezepte
          </TabsTrigger>
          <TabsTrigger value="products" className="text-xs">
            Produkte
          </TabsTrigger>
          <TabsTrigger value="micros" className="text-xs">
            Mikros
          </TabsTrigger>
          <TabsTrigger value="shopping" className="text-xs">
            Einkauf
          </TabsTrigger>
          <TabsTrigger value="categories" className="text-xs">
            Kategorien
          </TabsTrigger>
        </TabsList>

        <TabsContent value="diary" className="pt-2">
          <DiaryTab date={date} />
        </TabsContent>

        <TabsContent value="recipes" className="pt-2">
          <RecipesTab date={date} />
        </TabsContent>

        <TabsContent value="products" className="pt-2">
          <ProductsTab date={date} />
        </TabsContent>

        <TabsContent value="micros" className="pt-2">
          <MicrosTab date={date} />
        </TabsContent>

        <TabsContent value="shopping" className="pt-2">
          <ShoppingTab />
        </TabsContent>

        <TabsContent value="categories" className="pt-2">
          <CategoriesTab />
        </TabsContent>
      </Tabs>

      <MacroFinderDialog
        open={macroFinderOpen}
        onOpenChange={setMacroFinderOpen}
        date={date}
      />
    </div>
  );
}

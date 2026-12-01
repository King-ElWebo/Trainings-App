"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Check,
  Plus,
  ShoppingCart,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ShoppingGeneratorDialog } from "@/components/nutrition/shopping-generator-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  localDb,
  softDeleteLocalRecord,
  softDeleteLocalRecordsBatch,
  upsertLocalRecord,
  type LocalShoppingListItem,
} from "@/db/local";
import { cn } from "@/lib/utils";

export function ShoppingTab() {
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [name, setName] = useState("");
  const [amountInput, setAmountInput] = useState("");

  const items = useLiveQuery(
    () =>
      localDb.shoppingListItems
        .filter((item) => item.deletedAt === null)
        .toArray(),
    [],
    [],
  );

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      if (a.isChecked !== b.isChecked) return a.isChecked ? 1 : -1;
      return a.name.localeCompare(b.name, "de");
    });
  }, [items]);

  const checkedCount = useMemo(
    () => items.filter((item) => item.isChecked).length,
    [items],
  );

  async function handleAddManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    const rawAmount = amountInput.trim();
    const numMatch = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(rawAmount);
    const amount = numMatch
      ? Math.max(0.1, Number(numMatch[1].replace(",", ".")))
      : 1;
    const unit = numMatch && numMatch[2].trim() ? numMatch[2].trim() : "Stk";

    await upsertLocalRecord("shoppingListItems", {
      name: cleanName,
      amount,
      unit,
      category: null,
      isChecked: false,
      productId: null,
      recipeId: null,
      notes: null,
    });

    setName("");
    setAmountInput("");
  }

  async function handleToggleCheck(item: LocalShoppingListItem) {
    await upsertLocalRecord("shoppingListItems", {
      ...item,
      isChecked: !item.isChecked,
    });
  }

  async function handleRemoveChecked() {
    const ids = items.filter((i) => i.isChecked).map((i) => i.id);
    if (ids.length === 0) return;
    await softDeleteLocalRecordsBatch("shoppingListItems", ids);
    toast.success(`${ids.length} abgehakte Artikel entfernt`);
  }

  async function handleClearAll() {
    const ids = items.map((i) => i.id);
    if (ids.length === 0) return;
    await softDeleteLocalRecordsBatch("shoppingListItems", ids);
    toast.success("Einkaufsliste geleert");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
          onClick={() => setGeneratorOpen(true)}
        >
          <Sparkles className="mr-1.5 size-4" />
          Aus Rezepten generieren
        </Button>

        <div className="flex gap-2">
          {checkedCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleRemoveChecked()}
            >
              Abgehakte entfernen ({checkedCount})
            </Button>
          )}
          {items.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleClearAll()}
              className="text-muted-foreground hover:text-destructive"
            >
              Liste leeren
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={handleAddManual} className="flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Artikel hinzufügen (z. B. Skyr, Beeren…)"
          className="flex-1"
        />
        <Input
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          placeholder="Menge (z. B. 500 g)"
          className="w-32"
        />
        <Button type="submit" variant="secondary" disabled={!name.trim()}>
          <Plus className="size-4" />
        </Button>
      </form>

      {sortedItems.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <ShoppingCart className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Deine Einkaufsliste ist leer.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border/70 bg-card/70">
          <CardContent className="divide-y divide-border/50 p-0">
            {sortedItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => void handleToggleCheck(item)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                      item.isChecked
                        ? "border-emerald-500 bg-emerald-500 text-emerald-950"
                        : "border-border bg-background",
                    )}
                  >
                    {item.isChecked && <Check className="size-3.5 stroke-[2.5]" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "truncate text-sm font-medium",
                        item.isChecked && "text-muted-foreground line-through",
                      )}
                    >
                      {item.name}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {item.amount} {item.unit}
                      {item.notes ? ` · ${item.notes}` : ""}
                    </p>
                  </div>
                </button>

                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() =>
                    void softDeleteLocalRecord("shoppingListItems", item.id)
                  }
                  aria-label="Artikel löschen"
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <ShoppingGeneratorDialog
        open={generatorOpen}
        onOpenChange={setGeneratorOpen}
      />
    </div>
  );
}

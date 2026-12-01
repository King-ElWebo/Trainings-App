"use client";

import { useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  localDb,
  softDeleteLocalRecord,
  upsertLocalRecord,
  type LocalCategory,
} from "@/db/local";
import type { CategoryType } from "@/db/schema";
import { CATEGORY_COLORS } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

export function CategoriesTab() {
  const [categoryType, setCategoryType] = useState<CategoryType>("product");

  const categories = useLiveQuery(
    () =>
      localDb.categories
        .filter((c) => c.deletedAt === null && c.type === categoryType)
        .sortBy("sortOrder"),
    [categoryType],
    [],
  );

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>(CATEGORY_COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState<string>(CATEGORY_COLORS[0]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = newName.trim();
    if (!clean) return;

    await upsertLocalRecord("categories", {
      name: clean,
      type: categoryType,
      color: newColor,
      sortOrder: categories.length,
    });
    setNewName("");
    toast.success(`Kategorie "${clean}" erstellt`);
  }

  function startEdit(cat: LocalCategory) {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
  }

  async function saveEdit(cat: LocalCategory) {
    const clean = editName.trim();
    if (!clean) return;
    await upsertLocalRecord("categories", {
      ...cat,
      name: clean,
      color: editColor,
    });
    setEditingId(null);
    toast.success("Kategorie aktualisiert");
  }

  async function handleDelete(cat: LocalCategory) {
    await softDeleteLocalRecord("categories", cat.id);
    toast.success(`Kategorie "${cat.name}" gelöscht`);
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={categoryType === "product" ? "default" : "outline"}
          onClick={() => {
            setCategoryType("product");
            setEditingId(null);
          }}
        >
          Produkt-Kategorien
        </Button>
        <Button
          type="button"
          size="sm"
          variant={categoryType === "recipe" ? "default" : "outline"}
          onClick={() => {
            setCategoryType("recipe");
            setEditingId(null);
          }}
        >
          Rezept-Kategorien
        </Button>
      </div>

      <Card className="border-border/70 bg-card/70">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            {categoryType === "product"
              ? "Neue Produkt-Kategorie"
              : "Neue Rezept-Kategorie"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="flex gap-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={
                  categoryType === "product"
                    ? "z. B. Proteinquellen, Snacks, Getränke…"
                    : "z. B. Frühstück, Meal Prep, High Protein…"
                }
              />
              <Button
                type="submit"
                disabled={!newName.trim()}
                className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
              >
                <Plus className="mr-1.5 size-4" />
                Anlegen
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Farbe:</span>
              {CATEGORY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  aria-label={`Farbe ${color}`}
                  className={cn(
                    "size-6 rounded-full transition-transform",
                    newColor === color &&
                      "scale-110 ring-2 ring-white ring-offset-2 ring-offset-background",
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </form>
        </CardContent>
      </Card>

      {categories.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Noch keine{" "}
            {categoryType === "product" ? "Produkt-" : "Rezept-"}Kategorien
            angelegt.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {categories.map((cat) => {
            const isEditing = editingId === cat.id;

            return (
              <Card key={cat.id} className="border-border/70 bg-card/70">
                <CardContent className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  {isEditing ? (
                    <div className="flex flex-1 flex-col gap-2.5">
                      <div className="flex gap-2">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-8"
                        />
                        <Button
                          type="button"
                          size="icon-sm"
                          onClick={() => void saveEdit(cat)}
                          className="bg-emerald-500 text-emerald-950 hover:bg-emerald-400"
                        >
                          <Check className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CATEGORY_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setEditColor(color)}
                            className={cn(
                              "size-5 rounded-full",
                              editColor === color &&
                                "ring-2 ring-white ring-offset-1 ring-offset-background",
                            )}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="size-3.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-sm font-medium">{cat.name}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => startEdit(cat)}
                          aria-label="Kategorie umbenennen"
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => void handleDelete(cat)}
                          aria-label="Kategorie löschen"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

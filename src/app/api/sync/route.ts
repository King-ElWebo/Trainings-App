import { NextResponse } from "next/server";
import { gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bodyMetrics,
  categories,
  dailyCheckins,
  dailyState,
  exercises,
  foodLogs,
  products,
  progressPhotos,
  recipeItems,
  recipes,
  shoppingListItems,
  userSettings,
  workoutSets,
  workoutTemplateExercises,
  workoutTemplates,
  workouts,
  type CalorieMode,
  type CategoryType,
  type DayType,
  type DayTypeTargets,
  type LoggedVia,
  type MacroTargets,
  type MealSlot,
  type Micros,
  type PhotoPose,
  type ProductSource,
  type SetType,
} from "@/db/schema";

// ============================================================================
// Zod Schemas für Sync-Payloads (alle 16 Tabellen, strikt typisiert ohne `any`)
// ============================================================================

const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().datetime());

const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const microsSchema: z.ZodType<Micros> = z.object({
  magnesiumMg: z.number().optional(),
  zincMg: z.number().optional(),
  ironMg: z.number().optional(),
  calciumMg: z.number().optional(),
  potassiumMg: z.number().optional(),
  vitaminDUg: z.number().optional(),
  vitaminCMg: z.number().optional(),
  vitaminB12Ug: z.number().optional(),
  omega3G: z.number().optional(),
});

const macroTargetsSchema: z.ZodType<MacroTargets> = z.object({
  kcal: z.number().min(0),
  proteinG: z.number().min(0),
  carbsG: z.number().min(0),
  fatG: z.number().min(0),
});

const calorieModeSchema: z.ZodType<CalorieMode> = z.enum([
  "fixed",
  "day_type",
  "activity_adaptive",
]);

const dayTypeSchema: z.ZodType<DayType> = z.enum([
  "rest",
  "strength",
  "cardio",
  "match",
  "training",
  "high_carb",
  "low_carb",
  "refeed",
]);

const dayTypeTargetsSchema: z.ZodType<DayTypeTargets> = z.object({
  rest: macroTargetsSchema.optional(),
  strength: macroTargetsSchema.optional(),
  cardio: macroTargetsSchema.optional(),
  match: macroTargetsSchema.optional(),
  training: macroTargetsSchema.optional(),
  high_carb: macroTargetsSchema.optional(),
  low_carb: macroTargetsSchema.optional(),
  refeed: macroTargetsSchema.optional(),
});

const categoryTypeSchema: z.ZodType<CategoryType> = z.enum([
  "product",
  "recipe",
]);

const productSourceSchema: z.ZodType<ProductSource> = z.enum([
  "off",
  "manual",
  "ai",
]);

const mealSlotSchema: z.ZodType<MealSlot> = z.enum([
  "breakfast",
  "pre_workout",
  "lunch",
  "post_workout",
  "dinner",
  "snack",
]);

const loggedViaSchema: z.ZodType<LoggedVia> = z.enum([
  "manual",
  "barcode",
  "recipe",
  "ai_scan",
]);

const photoPoseSchema: z.ZodType<PhotoPose> = z.enum([
  "front",
  "side",
  "back",
  "other",
]);

const setTypeSchema: z.ZodType<SetType> = z.enum([
  "warmup",
  "working",
  "dropset",
  "failure",
]);

const syncBaseFields = {
  id: z.string().uuid(),
  updatedAt: isoDateTimeSchema,
  deletedAt: isoDateTimeSchema.nullable(),
};

const userSettingsRecordSchema = z.object({
  ...syncBaseFields,
  calorieMode: calorieModeSchema,
  fixedTargets: macroTargetsSchema,
  dayTypeTargets: dayTypeTargetsSchema,
  activityBurnFactor: z.number(),
  plannedRestWeekdays: z.array(z.number().int().min(0).max(6)),
  microTargets: microsSchema,
});

const dailyStateRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  dayType: dayTypeSchema,
  isPlannedRestDay: z.boolean(),
  targetKcalOverride: z.number().nullable(),
  activeKcal: z.number().nullable(),
  steps: z.number().int().nullable(),
  sleepMinutes: z.number().int().nullable(),
  restingHr: z.number().int().nullable(),
  wearableSyncedAt: isoDateTimeSchema.nullable(),
});

const categoryRecordSchema = z.object({
  ...syncBaseFields,
  name: z.string().min(1),
  type: categoryTypeSchema,
  color: z.string().min(1),
  sortOrder: z.number().int(),
});

const productRecordSchema = z.object({
  ...syncBaseFields,
  barcode: z.string().nullable(),
  name: z.string().min(1),
  brand: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
  kcalPer100g: z.number(),
  proteinPer100g: z.number(),
  carbsPer100g: z.number(),
  fatPer100g: z.number(),
  fiberPer100g: z.number(),
  sugarPer100g: z.number(),
  saltPer100g: z.number(),
  microsPer100g: microsSchema,
  defaultServingG: z.number().positive(),
  servingLabel: z.string().nullable(),
  source: productSourceSchema,
  isFavorite: z.boolean(),
});

const recipeRecordSchema = z.object({
  ...syncBaseFields,
  name: z.string().min(1),
  description: z.string().nullable(),
  categoryId: z.string().uuid().nullable(),
  servings: z.number().positive(),
  totalWeightG: z.number().nonnegative(),
  instructions: z.string().nullable(),
  isFavorite: z.boolean(),
});

const recipeItemRecordSchema = z.object({
  ...syncBaseFields,
  recipeId: z.string().uuid(),
  productId: z.string().uuid(),
  amountG: z.number().nonnegative(),
  sortOrder: z.number().int(),
});

const foodLogRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  mealSlot: mealSlotSchema,
  productId: z.string().uuid().nullable(),
  recipeId: z.string().uuid().nullable(),
  mealGroupId: z.string().uuid().nullable(),
  mealGroupLabel: z.string().nullable(),
  nameSnapshot: z.string().min(1),
  amountG: z.number().nonnegative(),
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  fiber: z.number(),
  sugar: z.number(),
  salt: z.number(),
  micros: microsSchema,
  loggedVia: loggedViaSchema,
});

const shoppingListItemRecordSchema = z.object({
  ...syncBaseFields,
  name: z.string().min(1),
  amount: z.number().nonnegative(),
  unit: z.string().min(1),
  category: z.string().nullable(),
  isChecked: z.boolean(),
  productId: z.string().uuid().nullable(),
  recipeId: z.string().uuid().nullable(),
  notes: z.string().nullable(),
});

const bodyMetricRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  weightKg: z.number().nullable(),
  bodyFatPct: z.number().nullable(),
  waistCm: z.number().nullable(),
  chestCm: z.number().nullable(),
  armCm: z.number().nullable(),
  thighCm: z.number().nullable(),
  notes: z.string().nullable(),
});

const dailyCheckinRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  energy: z.number().int().nullable(),
  hunger: z.number().int().nullable(),
  stress: z.number().int().nullable(),
  soreness: z.number().int().nullable(),
  digestion: z.number().int().nullable(),
  mood: z.number().int().nullable(),
  notes: z.string().nullable(),
});

const progressPhotoRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  pose: photoPoseSchema,
  blobPath: z.string().min(1),
  notes: z.string().nullable(),
});

const exerciseRecordSchema = z.object({
  ...syncBaseFields,
  name: z.string().min(1),
  muscleGroup: z.string().min(1),
  equipment: z.string().nullable(),
  isCompound: z.boolean(),
  notes: z.string().nullable(),
  externalId: z.string().nullable(),
});

const workoutTemplateRecordSchema = z.object({
  ...syncBaseFields,
  name: z.string().min(1),
  description: z.string().nullable(),
  dayType: dayTypeSchema,
  sortOrder: z.number().int(),
});

const workoutTemplateExerciseRecordSchema = z.object({
  ...syncBaseFields,
  templateId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  sortOrder: z.number().int(),
  targetSets: z.number().int().positive(),
  targetRepsMin: z.number().int().positive(),
  targetRepsMax: z.number().int().positive(),
  restSeconds: z.number().int().nonnegative(),
  notes: z.string().nullable(),
});

const workoutRecordSchema = z.object({
  ...syncBaseFields,
  date: localDateSchema,
  templateId: z.string().uuid().nullable(),
  name: z.string().min(1),
  startedAt: isoDateTimeSchema.nullable(),
  endedAt: isoDateTimeSchema.nullable(),
  durationMinutes: z.number().int().nullable(),
  totalVolumeKg: z.number().nullable(),
  notes: z.string().nullable(),
  externalId: z.string().nullable(),
  externalSource: z.string().nullable(),
});

const workoutSetRecordSchema = z.object({
  ...syncBaseFields,
  workoutId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  setIndex: z.number().int().nonnegative(),
  setType: setTypeSchema,
  weightKg: z.number().nonnegative(),
  reps: z.number().int().nonnegative(),
  rpe: z.number().nullable(),
  rir: z.number().int().nullable(),
  isCompleted: z.boolean(),
  notes: z.string().nullable(),
});

const mutationSchema = z.discriminatedUnion("table", [
  z.object({
    table: z.literal("userSettings"),
    record: userSettingsRecordSchema,
  }),
  z.object({
    table: z.literal("dailyState"),
    record: dailyStateRecordSchema,
  }),
  z.object({
    table: z.literal("categories"),
    record: categoryRecordSchema,
  }),
  z.object({
    table: z.literal("products"),
    record: productRecordSchema,
  }),
  z.object({
    table: z.literal("recipes"),
    record: recipeRecordSchema,
  }),
  z.object({
    table: z.literal("recipeItems"),
    record: recipeItemRecordSchema,
  }),
  z.object({
    table: z.literal("foodLogs"),
    record: foodLogRecordSchema,
  }),
  z.object({
    table: z.literal("shoppingListItems"),
    record: shoppingListItemRecordSchema,
  }),
  z.object({
    table: z.literal("bodyMetrics"),
    record: bodyMetricRecordSchema,
  }),
  z.object({
    table: z.literal("dailyCheckins"),
    record: dailyCheckinRecordSchema,
  }),
  z.object({
    table: z.literal("progressPhotos"),
    record: progressPhotoRecordSchema,
  }),
  z.object({
    table: z.literal("exercises"),
    record: exerciseRecordSchema,
  }),
  z.object({
    table: z.literal("workoutTemplates"),
    record: workoutTemplateRecordSchema,
  }),
  z.object({
    table: z.literal("workoutTemplateExercises"),
    record: workoutTemplateExerciseRecordSchema,
  }),
  z.object({
    table: z.literal("workouts"),
    record: workoutRecordSchema,
  }),
  z.object({
    table: z.literal("workoutSets"),
    record: workoutSetRecordSchema,
  }),
]);

const syncRequestSchema = z.object({
  lastPulledAt: isoDateTimeSchema.nullable().optional(),
  mutations: z.array(mutationSchema).default([]),
});

type SyncMutation = z.infer<typeof mutationSchema>;

// Strikte Foreign-Key-Reihenfolge für den Push (alle 16 Tabellen)
const TABLE_PUSH_ORDER: Record<SyncMutation["table"], number> = {
  userSettings: 1,
  dailyState: 2,
  categories: 3,
  products: 4,
  recipes: 5,
  recipeItems: 6,
  foodLogs: 7,
  shoppingListItems: 8,
  bodyMetrics: 9,
  dailyCheckins: 10,
  progressPhotos: 11,
  exercises: 12,
  workoutTemplates: 13,
  workoutTemplateExercises: 14,
  workouts: 15,
  workoutSets: 16,
};

function toDateOrNull(iso: string | null): Date | null {
  return iso ? new Date(iso) : null;
}

async function applyMutation(mutation: SyncMutation): Promise<void> {
  switch (mutation.table) {
    case "userSettings": {
      const r = mutation.record;
      await db
        .insert(userSettings)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          calorieMode: r.calorieMode,
          fixedTargets: r.fixedTargets,
          dayTypeTargets: r.dayTypeTargets,
          activityBurnFactor: r.activityBurnFactor,
          plannedRestWeekdays: r.plannedRestWeekdays,
          microTargets: r.microTargets,
        })
        .onConflictDoUpdate({
          target: userSettings.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            calorieMode: sql`excluded.calorie_mode`,
            fixedTargets: sql`excluded.fixed_targets`,
            dayTypeTargets: sql`excluded.day_type_targets`,
            activityBurnFactor: sql`excluded.activity_burn_factor`,
            plannedRestWeekdays: sql`excluded.planned_rest_weekdays`,
            microTargets: sql`excluded.micro_targets`,
          },
          setWhere: sql`excluded.updated_at >= ${userSettings.updatedAt}`,
        });
      break;
    }

    case "dailyState": {
      const r = mutation.record;
      await db
        .insert(dailyState)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          dayType: r.dayType,
          isPlannedRestDay: r.isPlannedRestDay,
          targetKcalOverride: r.targetKcalOverride,
          activeKcal: r.activeKcal,
          steps: r.steps,
          sleepMinutes: r.sleepMinutes,
          restingHr: r.restingHr,
          wearableSyncedAt: toDateOrNull(r.wearableSyncedAt),
        })
        .onConflictDoUpdate({
          target: dailyState.date,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            dayType: sql`excluded.day_type`,
            isPlannedRestDay: sql`excluded.is_planned_rest_day`,
            targetKcalOverride: sql`excluded.target_kcal_override`,
            activeKcal: sql`excluded.active_kcal`,
            steps: sql`excluded.steps`,
            sleepMinutes: sql`excluded.sleep_minutes`,
            restingHr: sql`excluded.resting_hr`,
            wearableSyncedAt: sql`excluded.wearable_synced_at`,
          },
          setWhere: sql`excluded.updated_at >= ${dailyState.updatedAt}`,
        });
      break;
    }

    case "categories": {
      const r = mutation.record;
      await db
        .insert(categories)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          name: r.name,
          type: r.type,
          color: r.color,
          sortOrder: r.sortOrder,
        })
        .onConflictDoUpdate({
          target: categories.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            name: sql`excluded.name`,
            type: sql`excluded.type`,
            color: sql`excluded.color`,
            sortOrder: sql`excluded.sort_order`,
          },
          setWhere: sql`excluded.updated_at >= ${categories.updatedAt}`,
        });
      break;
    }

    case "products": {
      const r = mutation.record;
      await db
        .insert(products)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          barcode: r.barcode,
          name: r.name,
          brand: r.brand,
          categoryId: r.categoryId,
          kcalPer100g: r.kcalPer100g,
          proteinPer100g: r.proteinPer100g,
          carbsPer100g: r.carbsPer100g,
          fatPer100g: r.fatPer100g,
          fiberPer100g: r.fiberPer100g,
          sugarPer100g: r.sugarPer100g,
          saltPer100g: r.saltPer100g,
          microsPer100g: r.microsPer100g,
          defaultServingG: r.defaultServingG,
          servingLabel: r.servingLabel,
          source: r.source,
          isFavorite: r.isFavorite,
        })
        .onConflictDoUpdate({
          target: products.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            barcode: sql`excluded.barcode`,
            name: sql`excluded.name`,
            brand: sql`excluded.brand`,
            categoryId: sql`excluded.category_id`,
            kcalPer100g: sql`excluded.kcal_per_100g`,
            proteinPer100g: sql`excluded.protein_per_100g`,
            carbsPer100g: sql`excluded.carbs_per_100g`,
            fatPer100g: sql`excluded.fat_per_100g`,
            fiberPer100g: sql`excluded.fiber_per_100g`,
            sugarPer100g: sql`excluded.sugar_per_100g`,
            saltPer100g: sql`excluded.salt_per_100g`,
            microsPer100g: sql`excluded.micros_per_100g`,
            defaultServingG: sql`excluded.default_serving_g`,
            servingLabel: sql`excluded.serving_label`,
            source: sql`excluded.source`,
            isFavorite: sql`excluded.is_favorite`,
          },
          setWhere: sql`excluded.updated_at >= ${products.updatedAt}`,
        });
      break;
    }

    case "recipes": {
      const r = mutation.record;
      await db
        .insert(recipes)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          name: r.name,
          description: r.description,
          categoryId: r.categoryId,
          servings: r.servings,
          totalWeightG: r.totalWeightG,
          instructions: r.instructions,
          isFavorite: r.isFavorite,
        })
        .onConflictDoUpdate({
          target: recipes.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            categoryId: sql`excluded.category_id`,
            servings: sql`excluded.servings`,
            totalWeightG: sql`excluded.total_weight_g`,
            instructions: sql`excluded.instructions`,
            isFavorite: sql`excluded.is_favorite`,
          },
          setWhere: sql`excluded.updated_at >= ${recipes.updatedAt}`,
        });
      break;
    }

    case "recipeItems": {
      const r = mutation.record;
      await db
        .insert(recipeItems)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          recipeId: r.recipeId,
          productId: r.productId,
          amountG: r.amountG,
          sortOrder: r.sortOrder,
        })
        .onConflictDoUpdate({
          target: recipeItems.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            recipeId: sql`excluded.recipe_id`,
            productId: sql`excluded.product_id`,
            amountG: sql`excluded.amount_g`,
            sortOrder: sql`excluded.sort_order`,
          },
          setWhere: sql`excluded.updated_at >= ${recipeItems.updatedAt}`,
        });
      break;
    }

    case "foodLogs": {
      const r = mutation.record;
      await db
        .insert(foodLogs)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          mealSlot: r.mealSlot,
          productId: r.productId,
          recipeId: r.recipeId,
          mealGroupId: r.mealGroupId,
          mealGroupLabel: r.mealGroupLabel,
          nameSnapshot: r.nameSnapshot,
          amountG: r.amountG,
          kcal: r.kcal,
          protein: r.protein,
          carbs: r.carbs,
          fat: r.fat,
          fiber: r.fiber,
          sugar: r.sugar,
          salt: r.salt,
          micros: r.micros,
          loggedVia: r.loggedVia,
        })
        .onConflictDoUpdate({
          target: foodLogs.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            date: sql`excluded.date`,
            mealSlot: sql`excluded.meal_slot`,
            productId: sql`excluded.product_id`,
            recipeId: sql`excluded.recipe_id`,
            mealGroupId: sql`excluded.meal_group_id`,
            mealGroupLabel: sql`excluded.meal_group_label`,
            nameSnapshot: sql`excluded.name_snapshot`,
            amountG: sql`excluded.amount_g`,
            kcal: sql`excluded.kcal`,
            protein: sql`excluded.protein`,
            carbs: sql`excluded.carbs`,
            fat: sql`excluded.fat`,
            fiber: sql`excluded.fiber`,
            sugar: sql`excluded.sugar`,
            salt: sql`excluded.salt`,
            micros: sql`excluded.micros`,
            loggedVia: sql`excluded.logged_via`,
          },
          setWhere: sql`excluded.updated_at >= ${foodLogs.updatedAt}`,
        });
      break;
    }

    case "shoppingListItems": {
      const r = mutation.record;
      await db
        .insert(shoppingListItems)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          name: r.name,
          amount: r.amount,
          unit: r.unit,
          category: r.category,
          isChecked: r.isChecked,
          productId: r.productId,
          recipeId: r.recipeId,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: shoppingListItems.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            name: sql`excluded.name`,
            amount: sql`excluded.amount`,
            unit: sql`excluded.unit`,
            category: sql`excluded.category`,
            isChecked: sql`excluded.is_checked`,
            productId: sql`excluded.product_id`,
            recipeId: sql`excluded.recipe_id`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${shoppingListItems.updatedAt}`,
        });
      break;
    }

    case "bodyMetrics": {
      const r = mutation.record;
      await db
        .insert(bodyMetrics)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          weightKg: r.weightKg,
          bodyFatPct: r.bodyFatPct,
          waistCm: r.waistCm,
          chestCm: r.chestCm,
          armCm: r.armCm,
          thighCm: r.thighCm,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: bodyMetrics.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            date: sql`excluded.date`,
            weightKg: sql`excluded.weight_kg`,
            bodyFatPct: sql`excluded.body_fat_pct`,
            waistCm: sql`excluded.waist_cm`,
            chestCm: sql`excluded.chest_cm`,
            armCm: sql`excluded.arm_cm`,
            thighCm: sql`excluded.thigh_cm`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${bodyMetrics.updatedAt}`,
        });
      break;
    }

    case "dailyCheckins": {
      const r = mutation.record;
      await db
        .insert(dailyCheckins)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          energy: r.energy,
          hunger: r.hunger,
          stress: r.stress,
          soreness: r.soreness,
          digestion: r.digestion,
          mood: r.mood,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: dailyCheckins.date,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            energy: sql`excluded.energy`,
            hunger: sql`excluded.hunger`,
            stress: sql`excluded.stress`,
            soreness: sql`excluded.soreness`,
            digestion: sql`excluded.digestion`,
            mood: sql`excluded.mood`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${dailyCheckins.updatedAt}`,
        });
      break;
    }

    case "progressPhotos": {
      const r = mutation.record;
      await db
        .insert(progressPhotos)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          pose: r.pose,
          blobPath: r.blobPath,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: progressPhotos.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            date: sql`excluded.date`,
            pose: sql`excluded.pose`,
            blobPath: sql`excluded.blob_path`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${progressPhotos.updatedAt}`,
        });
      break;
    }

    case "exercises": {
      const r = mutation.record;
      await db
        .insert(exercises)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          name: r.name,
          muscleGroup: r.muscleGroup,
          equipment: r.equipment,
          isCompound: r.isCompound,
          notes: r.notes,
          externalId: r.externalId,
        })
        .onConflictDoUpdate({
          target: exercises.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            name: sql`excluded.name`,
            muscleGroup: sql`excluded.muscle_group`,
            equipment: sql`excluded.equipment`,
            isCompound: sql`excluded.is_compound`,
            notes: sql`excluded.notes`,
            externalId: sql`excluded.external_id`,
          },
          setWhere: sql`excluded.updated_at >= ${exercises.updatedAt}`,
        });
      break;
    }

    case "workoutTemplates": {
      const r = mutation.record;
      await db
        .insert(workoutTemplates)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          name: r.name,
          description: r.description,
          dayType: r.dayType,
          sortOrder: r.sortOrder,
        })
        .onConflictDoUpdate({
          target: workoutTemplates.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            dayType: sql`excluded.day_type`,
            sortOrder: sql`excluded.sort_order`,
          },
          setWhere: sql`excluded.updated_at >= ${workoutTemplates.updatedAt}`,
        });
      break;
    }

    case "workoutTemplateExercises": {
      const r = mutation.record;
      await db
        .insert(workoutTemplateExercises)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          templateId: r.templateId,
          exerciseId: r.exerciseId,
          sortOrder: r.sortOrder,
          targetSets: r.targetSets,
          targetRepsMin: r.targetRepsMin,
          targetRepsMax: r.targetRepsMax,
          restSeconds: r.restSeconds,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: workoutTemplateExercises.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            templateId: sql`excluded.template_id`,
            exerciseId: sql`excluded.exercise_id`,
            sortOrder: sql`excluded.sort_order`,
            targetSets: sql`excluded.target_sets`,
            targetRepsMin: sql`excluded.target_reps_min`,
            targetRepsMax: sql`excluded.target_reps_max`,
            restSeconds: sql`excluded.rest_seconds`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${workoutTemplateExercises.updatedAt}`,
        });
      break;
    }

    case "workouts": {
      const r = mutation.record;
      await db
        .insert(workouts)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          date: r.date,
          templateId: r.templateId,
          name: r.name,
          startedAt: toDateOrNull(r.startedAt),
          endedAt: toDateOrNull(r.endedAt),
          durationMinutes: r.durationMinutes,
          totalVolumeKg: r.totalVolumeKg,
          notes: r.notes,
          externalId: r.externalId,
          externalSource: r.externalSource,
        })
        .onConflictDoUpdate({
          target: workouts.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            date: sql`excluded.date`,
            templateId: sql`excluded.template_id`,
            name: sql`excluded.name`,
            startedAt: sql`excluded.started_at`,
            endedAt: sql`excluded.ended_at`,
            durationMinutes: sql`excluded.duration_minutes`,
            totalVolumeKg: sql`excluded.total_volume_kg`,
            notes: sql`excluded.notes`,
            externalId: sql`excluded.external_id`,
            externalSource: sql`excluded.external_source`,
          },
          setWhere: sql`excluded.updated_at >= ${workouts.updatedAt}`,
        });
      break;
    }

    case "workoutSets": {
      const r = mutation.record;
      await db
        .insert(workoutSets)
        .values({
          id: r.id,
          updatedAt: new Date(r.updatedAt),
          deletedAt: toDateOrNull(r.deletedAt),
          workoutId: r.workoutId,
          exerciseId: r.exerciseId,
          setIndex: r.setIndex,
          setType: r.setType,
          weightKg: r.weightKg,
          reps: r.reps,
          rpe: r.rpe,
          rir: r.rir,
          isCompleted: r.isCompleted,
          notes: r.notes,
        })
        .onConflictDoUpdate({
          target: workoutSets.id,
          set: {
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            workoutId: sql`excluded.workout_id`,
            exerciseId: sql`excluded.exercise_id`,
            setIndex: sql`excluded.set_index`,
            setType: sql`excluded.set_type`,
            weightKg: sql`excluded.weight_kg`,
            reps: sql`excluded.reps`,
            rpe: sql`excluded.rpe`,
            rir: sql`excluded.rir`,
            isCompleted: sql`excluded.is_completed`,
            notes: sql`excluded.notes`,
          },
          setWhere: sql`excluded.updated_at >= ${workoutSets.updatedAt}`,
        });
      break;
    }
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();
    const parsed = syncRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Ungültiger Sync-Payload",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { lastPulledAt, mutations } = parsed.data;

    // 1. Push in Foreign-Key-Reihenfolge
    const orderedMutations = [...mutations].sort(
      (a, b) => TABLE_PUSH_ORDER[a.table] - TABLE_PUSH_ORDER[b.table],
    );

    for (const mutation of orderedMutations) {
      await applyMutation(mutation);
    }

    // 2. Pull ab `lastPulledAt` (inkl. Soft-Deletes)
    const serverTime = new Date();
    const sinceDate = lastPulledAt ? new Date(lastPulledAt) : null;

    const [
      settingsRows,
      dailyStateRows,
      categoryRows,
      productRows,
      recipeRows,
      recipeItemRows,
      foodLogRows,
      shoppingRows,
      bodyMetricRows,
      dailyCheckinRows,
      progressPhotoRows,
      exerciseRows,
      templateRows,
      templateExerciseRows,
      workoutRows,
      workoutSetRows,
    ] = await Promise.all([
      sinceDate
        ? db
            .select()
            .from(userSettings)
            .where(gt(userSettings.updatedAt, sinceDate))
        : db.select().from(userSettings),
      sinceDate
        ? db
            .select()
            .from(dailyState)
            .where(gt(dailyState.updatedAt, sinceDate))
        : db.select().from(dailyState),
      sinceDate
        ? db
            .select()
            .from(categories)
            .where(gt(categories.updatedAt, sinceDate))
        : db.select().from(categories),
      sinceDate
        ? db.select().from(products).where(gt(products.updatedAt, sinceDate))
        : db.select().from(products),
      sinceDate
        ? db.select().from(recipes).where(gt(recipes.updatedAt, sinceDate))
        : db.select().from(recipes),
      sinceDate
        ? db
            .select()
            .from(recipeItems)
            .where(gt(recipeItems.updatedAt, sinceDate))
        : db.select().from(recipeItems),
      sinceDate
        ? db.select().from(foodLogs).where(gt(foodLogs.updatedAt, sinceDate))
        : db.select().from(foodLogs),
      sinceDate
        ? db
            .select()
            .from(shoppingListItems)
            .where(gt(shoppingListItems.updatedAt, sinceDate))
        : db.select().from(shoppingListItems),
      sinceDate
        ? db
            .select()
            .from(bodyMetrics)
            .where(gt(bodyMetrics.updatedAt, sinceDate))
        : db.select().from(bodyMetrics),
      sinceDate
        ? db
            .select()
            .from(dailyCheckins)
            .where(gt(dailyCheckins.updatedAt, sinceDate))
        : db.select().from(dailyCheckins),
      sinceDate
        ? db
            .select()
            .from(progressPhotos)
            .where(gt(progressPhotos.updatedAt, sinceDate))
        : db.select().from(progressPhotos),
      sinceDate
        ? db.select().from(exercises).where(gt(exercises.updatedAt, sinceDate))
        : db.select().from(exercises),
      sinceDate
        ? db
            .select()
            .from(workoutTemplates)
            .where(gt(workoutTemplates.updatedAt, sinceDate))
        : db.select().from(workoutTemplates),
      sinceDate
        ? db
            .select()
            .from(workoutTemplateExercises)
            .where(gt(workoutTemplateExercises.updatedAt, sinceDate))
        : db.select().from(workoutTemplateExercises),
      sinceDate
        ? db.select().from(workouts).where(gt(workouts.updatedAt, sinceDate))
        : db.select().from(workouts),
      sinceDate
        ? db
            .select()
            .from(workoutSets)
            .where(gt(workoutSets.updatedAt, sinceDate))
        : db.select().from(workoutSets),
    ]);

    const serializeDates = <T extends { updatedAt: Date; deletedAt: Date | null }>(
      rows: T[],
    ) =>
      rows.map((row) => ({
        ...row,
        updatedAt: row.updatedAt.toISOString(),
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      }));

    return NextResponse.json({
      ok: true,
      serverTime: serverTime.toISOString(),
      changes: {
        userSettings: serializeDates(settingsRows),
        dailyState: dailyStateRows.map((row) => ({
          ...row,
          updatedAt: row.updatedAt.toISOString(),
          deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
          wearableSyncedAt: row.wearableSyncedAt
            ? row.wearableSyncedAt.toISOString()
            : null,
        })),
        categories: serializeDates(categoryRows),
        products: serializeDates(productRows),
        recipes: serializeDates(recipeRows),
        recipeItems: serializeDates(recipeItemRows),
        foodLogs: serializeDates(foodLogRows),
        shoppingListItems: serializeDates(shoppingRows),
        bodyMetrics: serializeDates(bodyMetricRows),
        dailyCheckins: serializeDates(dailyCheckinRows),
        progressPhotos: serializeDates(progressPhotoRows),
        exercises: serializeDates(exerciseRows),
        workoutTemplates: serializeDates(templateRows),
        workoutTemplateExercises: serializeDates(templateExerciseRows),
        workouts: workoutRows.map((row) => ({
          ...row,
          updatedAt: row.updatedAt.toISOString(),
          deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
          startedAt: row.startedAt ? row.startedAt.toISOString() : null,
          endedAt: row.endedAt ? row.endedAt.toISOString() : null,
        })),
        workoutSets: serializeDates(workoutSetRows),
      },
    });
  } catch (error) {
    console.error("Sync-Fehler:", error);
    const message =
      error instanceof Error ? error.message : "Unbekannter Sync-Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

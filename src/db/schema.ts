import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ============================================================================
// Shared JSONB & Domain TypeScript Types (Phases 1 - 5)
// ============================================================================

export type CalorieMode = "fixed" | "day_type" | "activity_adaptive";

export type DayType =
  | "rest"
  | "strength"
  | "cardio"
  | "match"
  | "training"
  | "high_carb"
  | "low_carb"
  | "refeed";

export interface MacroTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export type DayTypeTargets = Partial<Record<DayType, MacroTargets>>;

export interface Micros {
  magnesiumMg?: number;
  zincMg?: number;
  ironMg?: number;
  calciumMg?: number;
  potassiumMg?: number;
  vitaminDUg?: number;
  vitaminCMg?: number;
  vitaminB12Ug?: number;
  omega3G?: number;
}

export type CategoryType = "product" | "recipe";

export type ProductSource = "off" | "manual" | "ai";

export type MealSlot =
  | "breakfast"
  | "pre_workout"
  | "lunch"
  | "post_workout"
  | "dinner"
  | "snack";

export type LoggedVia = "manual" | "barcode" | "recipe" | "ai_scan";

export type PhotoPose = "front" | "side" | "back" | "other";

export type SetType = "warmup" | "working" | "dropset" | "failure";

// ============================================================================
// Helper: Einheitliche Sync-Spalten für alle Tabellen
// ============================================================================

const syncColumns = {
  id: uuid("id").defaultRandom().primaryKey(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};

// ============================================================================
// 1. User Settings (Phase 1 + 5)
// ============================================================================

export const userSettings = pgTable("user_settings", {
  ...syncColumns,
  calorieMode: text("calorie_mode")
    .$type<CalorieMode>()
    .notNull()
    .default("fixed"),
  fixedTargets: jsonb("fixed_targets")
    .$type<MacroTargets>()
    .notNull()
    .default({
      kcal: 2500,
      proteinG: 180,
      carbsG: 280,
      fatG: 70,
    }),
  dayTypeTargets: jsonb("day_type_targets")
    .$type<DayTypeTargets>()
    .notNull()
    .default({}),
  activityBurnFactor: real("activity_burn_factor").notNull().default(0.75),
  plannedRestWeekdays: jsonb("planned_rest_weekdays")
    .$type<number[]>()
    .notNull()
    .default([]),
  microTargets: jsonb("micro_targets")
    .$type<Micros>()
    .notNull()
    .default({}),
});

// ============================================================================
// 2. Daily State (Phase 1 + 5 Wearable / Tagestyp)
// ============================================================================

export const dailyState = pgTable(
  "daily_state",
  {
    ...syncColumns,
    date: text("date").notNull(),
    dayType: text("day_type").$type<DayType>().notNull().default("training"),
    isPlannedRestDay: boolean("is_planned_rest_day").notNull().default(false),
    targetKcalOverride: real("target_kcal_override"),
    activeKcal: real("active_kcal"),
    steps: integer("steps"),
    sleepMinutes: integer("sleep_minutes"),
    restingHr: integer("resting_hr"),
    wearableSyncedAt: timestamp("wearable_synced_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("daily_state_date_uidx").on(table.date)],
);

// ============================================================================
// 3. Categories (Phase 1 + 2)
// ============================================================================

export const categories = pgTable(
  "categories",
  {
    ...syncColumns,
    name: text("name").notNull(),
    type: text("type").$type<CategoryType>().notNull().default("product"),
    color: text("color").notNull().default("#10b981"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("categories_type_idx").on(table.type)],
);

// ============================================================================
// 4. Products (Phase 1)
// ============================================================================

export const products = pgTable(
  "products",
  {
    ...syncColumns,
    barcode: text("barcode"),
    name: text("name").notNull(),
    brand: text("brand"),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    kcalPer100g: real("kcal_per_100g").notNull().default(0),
    proteinPer100g: real("protein_per_100g").notNull().default(0),
    carbsPer100g: real("carbs_per_100g").notNull().default(0),
    fatPer100g: real("fat_per_100g").notNull().default(0),
    fiberPer100g: real("fiber_per_100g").notNull().default(0),
    sugarPer100g: real("sugar_per_100g").notNull().default(0),
    saltPer100g: real("salt_per_100g").notNull().default(0),
    microsPer100g: jsonb("micros_per_100g")
      .$type<Micros>()
      .notNull()
      .default({}),
    defaultServingG: real("default_serving_g").notNull().default(100),
    servingLabel: text("serving_label"),
    source: text("source").$type<ProductSource>().notNull().default("manual"),
    isFavorite: boolean("is_favorite").notNull().default(false),
  },
  (table) => [
    index("products_barcode_idx").on(table.barcode),
    index("products_name_idx").on(table.name),
    index("products_category_idx").on(table.categoryId),
  ],
);

// ============================================================================
// 5. Recipes & Recipe Items (Phase 2)
// ============================================================================

export const recipes = pgTable(
  "recipes",
  {
    ...syncColumns,
    name: text("name").notNull(),
    description: text("description"),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    servings: real("servings").notNull().default(1),
    totalWeightG: real("total_weight_g").notNull().default(0),
    instructions: text("instructions"),
    isFavorite: boolean("is_favorite").notNull().default(false),
  },
  (table) => [index("recipes_name_idx").on(table.name)],
);

export const recipeItems = pgTable(
  "recipe_items",
  {
    ...syncColumns,
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    amountG: real("amount_g").notNull().default(100),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("recipe_items_recipe_idx").on(table.recipeId),
    index("recipe_items_product_idx").on(table.productId),
  ],
);

// ============================================================================
// 6. Food Logs (Phase 1 + 2 Snapshot-Log)
// ============================================================================

export const foodLogs = pgTable(
  "food_logs",
  {
    ...syncColumns,
    date: text("date").notNull(),
    mealSlot: text("meal_slot").$type<MealSlot>().notNull(),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    mealGroupId: uuid("meal_group_id"),
    mealGroupLabel: text("meal_group_label"),
    nameSnapshot: text("name_snapshot").notNull(),
    amountG: real("amount_g").notNull().default(100),
    kcal: real("kcal").notNull().default(0),
    protein: real("protein").notNull().default(0),
    carbs: real("carbs").notNull().default(0),
    fat: real("fat").notNull().default(0),
    fiber: real("fiber").notNull().default(0),
    sugar: real("sugar").notNull().default(0),
    salt: real("salt").notNull().default(0),
    micros: jsonb("micros").$type<Micros>().notNull().default({}),
    loggedVia: text("logged_via").$type<LoggedVia>().notNull().default("manual"),
  },
  (table) => [
    index("food_logs_date_idx").on(table.date),
    index("food_logs_date_slot_idx").on(table.date, table.mealSlot),
    index("food_logs_meal_group_idx").on(table.mealGroupId),
  ],
);

// ============================================================================
// 7. Shopping List Items (Phase 2)
// ============================================================================

export const shoppingListItems = pgTable(
  "shopping_list_items",
  {
    ...syncColumns,
    name: text("name").notNull(),
    amount: real("amount").notNull().default(1),
    unit: text("unit").notNull().default("Stk"),
    category: text("category"),
    isChecked: boolean("is_checked").notNull().default(false),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
  },
  (table) => [index("shopping_list_checked_idx").on(table.isChecked)],
);

// ============================================================================
// 8. Body Metrics, Daily Checkins & Progress Photos (Phase 3)
// ============================================================================

export const bodyMetrics = pgTable(
  "body_metrics",
  {
    ...syncColumns,
    date: text("date").notNull(),
    weightKg: real("weight_kg"),
    bodyFatPct: real("body_fat_pct"),
    waistCm: real("waist_cm"),
    chestCm: real("chest_cm"),
    armCm: real("arm_cm"),
    thighCm: real("thigh_cm"),
    notes: text("notes"),
  },
  (table) => [index("body_metrics_date_idx").on(table.date)],
);

export const dailyCheckins = pgTable(
  "daily_checkins",
  {
    ...syncColumns,
    date: text("date").notNull(),
    energy: integer("energy"),
    hunger: integer("hunger"),
    stress: integer("stress"),
    soreness: integer("soreness"),
    digestion: integer("digestion"),
    mood: integer("mood"),
    notes: text("notes"),
  },
  (table) => [uniqueIndex("daily_checkins_date_uidx").on(table.date)],
);

export const progressPhotos = pgTable(
  "progress_photos",
  {
    ...syncColumns,
    date: text("date").notNull(),
    pose: text("pose").$type<PhotoPose>().notNull().default("front"),
    blobPath: text("blob_path").notNull(),
    notes: text("notes"),
  },
  (table) => [index("progress_photos_date_idx").on(table.date)],
);

// ============================================================================
// 9. Training: Exercises, Templates, Workouts & Sets (Phase 4 & 5)
// ============================================================================

export const exercises = pgTable(
  "exercises",
  {
    ...syncColumns,
    name: text("name").notNull(),
    muscleGroup: text("muscle_group").notNull(),
    equipment: text("equipment"),
    isCompound: boolean("is_compound").notNull().default(false),
    notes: text("notes"),
    externalId: text("external_id"),
  },
  (table) => [index("exercises_muscle_group_idx").on(table.muscleGroup)],
);

export const workoutTemplates = pgTable("workout_templates", {
  ...syncColumns,
  name: text("name").notNull(),
  description: text("description"),
  dayType: text("day_type").$type<DayType>().notNull().default("training"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const workoutTemplateExercises = pgTable(
  "workout_template_exercises",
  {
    ...syncColumns,
    templateId: uuid("template_id")
      .notNull()
      .references(() => workoutTemplates.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    targetSets: integer("target_sets").notNull().default(3),
    targetRepsMin: integer("target_reps_min").notNull().default(8),
    targetRepsMax: integer("target_reps_max").notNull().default(12),
    restSeconds: integer("rest_seconds").notNull().default(120),
    notes: text("notes"),
  },
  (table) => [
    index("wte_template_idx").on(table.templateId),
    index("wte_exercise_idx").on(table.exerciseId),
  ],
);

export const workouts = pgTable(
  "workouts",
  {
    ...syncColumns,
    date: text("date").notNull(),
    templateId: uuid("template_id").references(() => workoutTemplates.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes"),
    totalVolumeKg: real("total_volume_kg"),
    notes: text("notes"),
    externalId: text("external_id"),
    externalSource: text("external_source"),
  },
  (table) => [
    index("workouts_date_idx").on(table.date),
    uniqueIndex("workouts_external_uidx").on(
      table.externalSource,
      table.externalId,
    ),
  ],
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    ...syncColumns,
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    setIndex: integer("set_index").notNull().default(1),
    setType: text("set_type").$type<SetType>().notNull().default("working"),
    weightKg: real("weight_kg").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    rpe: real("rpe"),
    rir: integer("rir"),
    isCompleted: boolean("is_completed").notNull().default(true),
    notes: text("notes"),
  },
  (table) => [
    index("workout_sets_workout_idx").on(table.workoutId),
    index("workout_sets_exercise_idx").on(table.exerciseId),
  ],
);

export const schema = {
  userSettings,
  dailyState,
  categories,
  products,
  recipes,
  recipeItems,
  foodLogs,
  shoppingListItems,
  bodyMetrics,
  dailyCheckins,
  progressPhotos,
  exercises,
  workoutTemplates,
  workoutTemplateExercises,
  workouts,
  workoutSets,
};

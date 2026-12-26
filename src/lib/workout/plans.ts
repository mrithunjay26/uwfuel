import type { Weekday, WorkoutLogExercise, WorkoutPlanDay } from "@/lib/db/types";
import type { AIWorkoutDay } from "@/lib/workout/parse";

export const WEEKDAYS: Weekday[] = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday",
  friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};

export function emptyWorkoutWeek(): WorkoutPlanDay[] {
  return WEEKDAYS.map((weekday) => ({ weekday, label: "Rest", is_rest: true, exercises: [] }));
}

export function generatedDaysToWeek(days: AIWorkoutDay[]): WorkoutPlanDay[] {
  const week = emptyWorkoutWeek();
  days.slice(0, 7).forEach((day, index) => {
    week[index] = {
      weekday: WEEKDAYS[index],
      label: day.label || `Workout ${index + 1}`,
      is_rest: false,
      exercises: day.exercises.map(cloneTemplateExercise),
    };
  });
  return week;
}

function asArray<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  return value && typeof value === "object" ? Object.values(value).filter(Boolean) : [];
}

export function readPlanDays(days: WorkoutPlanDay[] | Record<string, WorkoutPlanDay> | null | undefined): WorkoutPlanDay[] {
  return asArray(days).map(({ optional_exercises, ...day }) => {
    const optional = asArray(optional_exercises);
    return {
      ...day,
      exercises: asArray(day.exercises),
      ...(optional.length ? { optional_exercises: optional } : {}),
    };
  });
}

export function fullWeek(days: WorkoutPlanDay[]): WorkoutPlanDay[] {
  const byDay = new Map(days.map((day) => [day.weekday, day]));
  return emptyWorkoutWeek().map((blank) => {
    const day = byDay.get(blank.weekday);
    if (!day) return blank;
    const { optional_exercises, ...rest } = day;
    return {
      ...rest,
      exercises: day.exercises.map(cloneTemplateExercise),
      ...(optional_exercises?.length ? { optional_exercises: optional_exercises.map(cloneTemplateExercise) } : {}),
    };
  });
}

export function cloneTemplateExercise(exercise: WorkoutLogExercise): WorkoutLogExercise {
  return { ...exercise, sets: (exercise.sets ?? []).map((set) => ({ ...set })) };
}

function toLoggerExercise(exercise: WorkoutLogExercise): WorkoutLogExercise {
  const target = exercise.sets?.[0];
  const targetText = exercise.sets?.length
    ? `Target: ${exercise.sets.length} × ${target?.reps || "—"}${exercise.tip ? ` · ${exercise.tip}` : ""}`
    : exercise.tip;
  return { ...exercise, ...(targetText ? { tip: targetText } : {}), sets: [] };
}

export function loggerExercisesFromPlan(day: WorkoutPlanDay): WorkoutLogExercise[] {
  return day.exercises.map(toLoggerExercise);
}

export function optionalLoggerExercises(day: WorkoutPlanDay | null): WorkoutLogExercise[] {
  if (!day || day.is_rest) return [];
  return (day.optional_exercises ?? []).map((exercise) => ({ ...toLoggerExercise(exercise), optional: true }));
}

export function planExercise(name: string): WorkoutLogExercise {
  return { name, sets: Array.from({ length: 3 }, () => ({ weight: 0, reps: 10 })) };
}

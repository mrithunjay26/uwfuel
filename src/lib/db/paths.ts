export const PATHS = {
  profile: (uid: string) => `users/${uid}/profile`,

  weights: (uid: string) => `users/${uid}/weights`,
  weight: (uid: string, dateKey: string) => `users/${uid}/weights/${dateKey}`,

  logs: (uid: string) => `users/${uid}/logs`,
  dayLogs: (uid: string, dateKey: string) => `users/${uid}/logs/${dateKey}`,
  logEntry: (uid: string, dateKey: string, entryId: string) =>
    `users/${uid}/logs/${dateKey}/${entryId}`,

  foodInventory: (uid: string) => `users/${uid}/food_inventory`,
  inventoryItem: (uid: string, id: string) => `users/${uid}/food_inventory/${id}`,

  pantry: (uid: string) => `users/${uid}/pantry`,
  pantryItem: (uid: string, id: string) => `users/${uid}/pantry/${id}`,
  kitchen: (uid: string) => `users/${uid}/kitchen`,

  onboardingProfile: (uid: string) => `users/${uid}/onboarding_profile`,
  foodExpenses: (uid: string) => `users/${uid}/food_expenses`,
  foodExpense: (uid: string, id: string) => `users/${uid}/food_expenses/${id}`,
  readiness: (uid: string, dateKey: string) => `users/${uid}/readiness/${dateKey}`,
  workoutScheduleOverrides: (uid: string) => `users/${uid}/workout_schedule_overrides`,
  workoutScheduleOverride: (uid: string, dateKey: string) => `users/${uid}/workout_schedule_overrides/${dateKey}`,

  planRepo: (uid: string) => `users/${uid}/daily_plan_repo`,
  dayPlanRepo: (uid: string, dateKey: string) =>
    `users/${uid}/daily_plan_repo/${dateKey}`,
  planEntry: (uid: string, dateKey: string, planId: string) =>
    `users/${uid}/daily_plan_repo/${dateKey}/${planId}`,

  activePlan: (uid: string) => `users/${uid}/active_plan`,

  planLibrary: (uid: string) => `users/${uid}/plan_library`,
  planLibraryEntry: (uid: string, planId: string) => `users/${uid}/plan_library/${planId}`,
  planSchedule: (uid: string) => `users/${uid}/plan_schedule`,
  planScheduleDay: (uid: string, weekday: string) => `users/${uid}/plan_schedule/${weekday}`,

  classSchedule: (uid: string) => `users/${uid}/class_schedule_by_weekday`,

  savedPlaces: (uid: string) => `users/${uid}/saved_places`,
  savedPlace: (uid: string, id: string) => `users/${uid}/saved_places/${id}`,

  chatHistory: (uid: string) => `users/${uid}/chat_history`,

  chatSessions: (uid: string) => `users/${uid}/chat_sessions`,
  chatSession: (uid: string, sessionId: string) =>
    `users/${uid}/chat_sessions/${sessionId}`,
  chatSessionMessages: (uid: string, sessionId: string) =>
    `users/${uid}/chat_sessions/${sessionId}/messages`,

  workoutRepo: (uid: string) => `users/${uid}/weekly_workout_repo`,
  weekWorkoutRepo: (uid: string, weekKey: string) =>
    `users/${uid}/weekly_workout_repo/${weekKey}`,
  workoutPlan: (uid: string, planId: string) =>
    `users/${uid}/weekly_workout_repo/${planId}`,

  activeWorkout: (uid: string) => `users/${uid}/active_workout_plan`,

  exerciseLibrary: (uid: string) => `users/${uid}/exercise_library`,

  exerciseNotes: (uid: string) => `users/${uid}/exercise_notes`,
  exerciseNote: (uid: string, key: string) => `users/${uid}/exercise_notes/${key}`,

  workoutLogs: (uid: string) => `users/${uid}/workout_logs`,

  workoutTemplates: (uid: string) => `users/${uid}/workout_templates`,

  mealRatings: (uid: string) => `users/${uid}/meal_ratings`,
  mealRating: (uid: string, key: string) => `users/${uid}/meal_ratings/${key}`,
  tasteEvents: (uid: string) => `users/${uid}/taste_events`,
  mealTiming: (uid: string) => `users/${uid}/meal_timing`,
  dayOverrides: (uid: string, dateKey: string) => `users/${uid}/day_overrides/${dateKey}`,
  dayOverride: (uid: string, dateKey: string, eventId: string) => `users/${uid}/day_overrides/${dateKey}/${eventId}`,
} as const;

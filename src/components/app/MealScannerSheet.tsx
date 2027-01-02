"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, Barcode, Bookmark, Camera, Check, Combine, Flame, ImagePlus, Images, Keyboard, Loader2, MapPin, MessageSquarePlus,
  Minus, Plus, RefreshCw, RotateCcw, Search, Sparkles, Trash2, X,
} from "lucide-react";
import { useUserDb } from "@/lib/hooks/useUserDb";
import { useConfig } from "@/lib/config/ConfigContext";
import { useCamera } from "@/lib/hooks/useCamera";
import { useFlatMenu } from "@/lib/hooks/useFlatMenu";
import { useOnboardingProfile } from "@/lib/hooks/useOnboardingProfile";
import { logFoodItem, saveInventoryFood, savePantryItem } from "@/lib/db/userDb";
import { todayPacificKey } from "@/lib/firebase/dining";
import { matchCampusItem } from "@/lib/nutrition/campusMatch";
import { MAX_PHOTOS, lookupFoodData, refineScan, scanImages, scanText, scanBarcode, searchFoods, type ScannedFood } from "@/lib/nutrition/scan";
import { assessEstimate, overallVerdict, type Assessment, type EstimateEvidence, type Verdict } from "@/lib/nutrition/evidence";
import { applyPortionNote, mergeRefined, toRefineItems, type RefineChange } from "@/lib/nutrition/refine";
import { EstimateCheck, VerdictChip } from "@/components/app/EstimateCheck";
import { photoToJpeg } from "@/lib/utils/photos";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";
import { EMPTY_SELECTION, buildLogEntry, needsChoices, priceLabel, startingPrice, type MealSelection } from "@/lib/menu/customize";
import { MealDetailSheet } from "@/components/app/MealDetailSheet";
import type { FoodFundingSource, FoodLogSelection } from "@/lib/db/types";
import { Portal } from "@/components/ui/Portal";
import { assessDietarySafety } from "@/lib/dietary/safety";
import { haptic } from "@/lib/utils/haptics";

type Mode = "photo" | "barcode" | "search" | "text";
type Phase = "capture" | "loading" | "results";

interface EditableFood {
  id: string;
  name: string;
  calories: number; protein: number; carbs: number; fat: number;
  servings: number;
  qty: string;
  servingDescription?: string;
  confidence?: number;
  grounded?: boolean;
  grams: number;
  per100: { calories: number; protein: number; carbs: number; fat: number } | null;
  match: FlatMenuItem | null;
  locationName: string;
  locationId: string;
  price: number;
  funding: FoodFundingSource;
  isCustom: boolean;
  evidence?: EstimateEvidence;
  lookedUpName?: string;
  portionSet?: boolean;
  edited?: boolean;
  range?: { low: number; high: number; verdict: Verdict };
  choices?: { text: string; selections: FoodLogSelection[] };
  caloriesIncomplete?: boolean;
}

interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}

interface Refined {
  note: string;
  changes: RefineChange[];
  before: { foods: EditableFood[]; ingredients: string[]; applied: string[] };
}

const CHANGE_LABEL: Record<RefineChange["kind"], string> = { added: "Added", removed: "Removed", portion: "New amount", swapped: "Corrected" };

let _uid = 0;
const nextId = () => `f${++_uid}`;

const VERDICT_TEXT: Record<Verdict, string> = {
  confirmed: "At least two food sources back up the calories for most of this meal.",
  plausible: "The numbers fit this kind of food, with fewer sources behind them.",
  check: "Something here looks off. Read the flagged items before you log.",
};

function assessFood(f: EditableFood): Assessment | null {
  if (!f.evidence || f.edited) return null;
  return assessEstimate({
    name: f.lookedUpName ?? f.name,
    evidence: f.evidence,
    grams: f.grams,
    portionSet: f.portionSet,
    campus: f.match && f.match.calories > 0 ? { name: f.match.name, calories: f.match.calories } : null,
  });
}

function rangeOf(f: EditableFood): { low: number; high: number; verdict: Verdict } | null {
  return assessFood(f) ?? (f.edited ? null : f.range ?? null);
}

function toEditable(food: ScannedFood, menu: FlatMenuItem[]): EditableFood {
  return {
    id: nextId(),
    name: food.name,
    calories: food.calories,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    servings: 1,
    qty: food.servingDescription || "",
    servingDescription: food.servingDescription,
    confidence: food.confidence,
    grounded: food.grounded,
    grams: food.grams && food.grams > 0 ? Math.round(food.grams) : 0,
    per100:
      food.grams && food.grams > 0
        ? {
            calories: (food.calories / food.grams) * 100,
            protein: (food.protein / food.grams) * 100,
            carbs: (food.carbs / food.grams) * 100,
            fat: (food.fat / food.grams) * 100,
          }
        : null,
    match: matchCampusItem(food.name, menu.filter((item) => item.calories_known !== false)),
    locationName: food.brand || "Scan",
    locationId: "scan",
    price: 0,
    funding: "unknown",
    isCustom: true,
    ...(food.evidence ? { evidence: food.evidence, lookedUpName: food.name } : {}),
  };
}

function blankFood(): EditableFood {
  return {
    id: nextId(),
    name: "",
    calories: 0, protein: 0, carbs: 0, fat: 0,
    servings: 1,
    qty: "",
    grams: 0,
    per100: null,
    match: null,
    locationName: "Manual",
    locationId: "manual",
    price: 0,
    funding: "unknown",
    isCustom: true,
  };
}

export function MealScannerSheet({
  open, onClose, onLogged, dateKey, target = "log", onAddedToPantry,
}: {
  open: boolean;
  onClose: () => void;
  onLogged?: (msg: string) => void;
  dateKey?: string;
  target?: "log" | "pantry";
  onAddedToPantry?: (msg: string) => void;
}) {
  const pantryMode = target === "pantry";
  const handle = useUserDb();
  const { cohereKey } = useConfig();
  const day = dateKey ?? todayPacificKey();
  const { items: menu } = useFlatMenu(open);
  const { profile: setupProfile } = useOnboardingProfile();
  const { videoRef, status, start, stop, captureFrame } = useCamera();

  const [mode, setMode] = useState<Mode>("photo");
  const [phase, setPhase] = useState<Phase>("capture");
  const [foods, setFoods] = useState<EditableFood[]>([]);
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [lastScan, setLastScan] = useState<{ kind: "photos" } | { kind: "text"; data: string } | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [refining, setRefining] = useState(false);
  const [refined, setRefined] = useState<Refined | null>(null);
  const [applied, setApplied] = useState<string[]>([]);
  const noteRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refined) statusRef.current?.scrollIntoView({ block: "nearest" });
  }, [refined]);
  const [importing, setImporting] = useState(false);
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<{ foodId: string; item: FlatMenuItem } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [logging, setLogging] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<ScannedFood[]>([]);
  const [searching, setSearching] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const abortRef = useRef<AbortController | null>(null);
  const dietaryAssessment = foods.length && setupProfile?.dietary
    ? assessDietarySafety(
        { name: foods.map((food) => food.name).join(", "), ingredients },
        setupProfile.dietary,
      )
    : null;

  useEffect(() => {
    if (open && phase === "capture" && (mode === "photo" || mode === "barcode")) start();
    else stop();
    return () => { if (!open) stop(); };
  }, [open, mode, phase]);

  useEffect(() => {
    if (open) return;
    abortRef.current?.abort();
    queueMicrotask(() => {
      setPhase("capture");
      setFoods([]);
      setIngredients([]);
      setError(null);
      setText("");
      setNote("");
      setLastScan(null);
      setRefining(false);
      setRefined(null);
      setApplied([]);
      setPhotos([]);
      setImporting(false);
      setLookingUp(null);
      setChoosing(null);
      setSearchQ("");
      setSearchResults([]);
      setSavedIds({});
      setMode("photo");
    });
  }, [open]);

  const runAnalyze = useCallback(
    async (fn: (signal: AbortSignal) => Promise<{ items: ScannedFood[]; ingredients: string[] }>) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setPhase("loading");
      setRefining(false);
      setRefined(null);
      setError(null);
      try {
        const { items, ingredients: ing } = await fn(ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (items.length === 0) {
          setError("No food recognized. Try again, get closer, or type it in.");
          setPhase("capture");
          return;
        }
        setFoods(items.map((f) => toEditable(f, menu)));
        setIngredients(ing);
        setPhase("results");
        haptic("medium");
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Something went wrong.");
        setPhase("capture");
      }
    },
    [menu],
  );

  const onShutter = useCallback(() => {
    const frame = captureFrame(1280, 0.75);
    if (!frame) { setError("Camera not ready yet."); return; }
    haptic("light");
    setError(null);
    setPhotos((prev) => (prev.length < MAX_PHOTOS ? [...prev, frame] : prev));
  }, [captureFrame]);

  const onPickFiles = useCallback(async (files: File[]) => {
    const room = MAX_PHOTOS - photos.length;
    if (files.length === 0 || room <= 0) return;
    setImporting(true);
    setError(null);
    const results = await Promise.allSettled(files.slice(0, room).map((file) => photoToJpeg(file)));
    const added = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    if (added.length < results.length) setError("One of those files couldn't be opened as a photo.");
    else if (files.length > room) setError(`Only ${MAX_PHOTOS} photos fit in one scan, so the rest were left out.`);
    setImporting(false);
  }, [photos.length]);

  const onAnalyzePhotos = useCallback(() => {
    if (photos.length === 0) return;
    haptic("light");
    setLastScan({ kind: "photos" });
    const context = [...applied, note.trim()].filter(Boolean).join(", ") || undefined;
    void runAnalyze((signal) => scanImages(photos, { cohereKey, note: context }, signal));
  }, [photos, runAnalyze, cohereKey, note, applied]);

  const addAngle = () => {
    setMode("photo");
    setPhase("capture");
    setError(null);
  };

  const onAnalyzeText = useCallback(() => {
    if (text.trim().length < 2) return;
    setLastScan({ kind: "text", data: text.trim() });
    void runAnalyze((signal) => scanText(text.trim(), { cohereKey }, signal));
  }, [text, runAnalyze, cohereKey]);

  const onBarcode = useCallback(
    (code: string) => {
      haptic("medium");
      setLastScan(null);
      void runAnalyze(async (signal) => {
        const { item } = await scanBarcode(code, signal);
        return { items: item ? [item] : [], ingredients: [] };
      });
    },
    [runAnalyze],
  );

  const onRefine = async () => {
    const ctx = note.trim();
    if (!lastScan || refining || ctx.length < 2) return;
    haptic("light");
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRefining(true);
    setError(null);
    setRefined(null);
    try {
      const reply = await refineScan({
        items: toRefineItems(foods),
        note: ctx,
        ...(lastScan.kind === "photos" ? { images: photos } : { description: lastScan.data }),
      }, { cohereKey }, ctrl.signal);
      if (ctrl.signal.aborted) return;
      let result = reply.items.length > 0
        ? mergeRefined(foods, reply.items, (food) => toEditable(food, menu))
        : { foods, changes: [] };
      if (result.changes.length === 0) result = applyPortionNote(foods, ctx);
      setRefined({ note: ctx, changes: result.changes, before: { foods, ingredients, applied } });
      if (result.changes.length > 0) {
        setFoods(result.foods);
        if (reply.ingredients.length > 0) setIngredients(reply.ingredients);
        setApplied([...applied, ctx]);
        setNote("");
        haptic("medium");
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "Couldn't apply that. Try again.");
    } finally {
      if (abortRef.current === ctrl) setRefining(false);
    }
  };

  const undoRefine = () => {
    if (!refined) return;
    haptic("light");
    setFoods(refined.before.foods);
    setIngredients(refined.before.ingredients);
    setApplied(refined.before.applied);
    setNote(refined.note);
    setRefined(null);
  };

  const appendContext = (chip: string) => {
    setNote((prev) => (prev.toLowerCase().includes(chip.trim().toLowerCase()) ? prev : prev.trim() ? `${prev.trim()}, ${chip}` : chip));
    if (chip.endsWith(" ")) noteRef.current?.focus();
  };

  const onSearch = useCallback(() => {
    const q = searchQ.trim();
    if (q.length < 2) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSearching(true);
    setError(null);
    searchFoods(q, ctrl.signal)
      .then((items) => { if (!ctrl.signal.aborted) setSearchResults(items); })
      .catch((e) => { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "Search failed."); })
      .finally(() => { if (!ctrl.signal.aborted) setSearching(false); });
  }, [searchQ]);

  const pickSearchResult = (f: ScannedFood) => {
    setFoods((prev) => [...prev, toEditable(f, menu)]);
    setIngredients([]);
    setPhase("results");
    haptic("medium");
  };

  const saveToInventory = (f: EditableFood) => {
    if (!handle) return;
    haptic("light");
    saveInventoryFood(handle.db, handle.uid, {
      name: f.name || "Food",
      calories: Math.round(f.calories * f.servings),
      protein_grams: Math.round(f.protein * f.servings),
      carbs_grams: Math.round(f.carbs * f.servings),
      fat_grams: Math.round(f.fat * f.servings),
      ...(f.servingDescription ? { serving: f.servingDescription } : {}),
    }).then(() => setSavedIds((m) => ({ ...m, [f.id]: true }))).catch(() => {});
  };

  useEffect(() => {
    if (!open || mode !== "barcode" || phase !== "capture" || status !== "active") return;
    let active = true;
    let intervalId: number | undefined;
    let zxingControls: { stop: () => void } | undefined;

    const hit = (code: string) => {
      if (!active || !code) return;
      active = false;
      if (intervalId) window.clearInterval(intervalId);
      zxingControls?.stop();
      onBarcode(code);
    };

    const Ctor = (window as unknown as { BarcodeDetector?: new (o?: unknown) => BarcodeDetectorLike })
      .BarcodeDetector;

    if (Ctor) {
      const detector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] });
      intervalId = window.setInterval(async () => {
        if (!active || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes[0]?.rawValue) hit(codes[0].rawValue);
        } catch { }
      }, 600);
    } else {
      import("@zxing/browser")
        .then(({ BrowserMultiFormatReader }) => {
          if (!active || !videoRef.current) return;
          const reader = new BrowserMultiFormatReader();
          return reader.decodeFromVideoElement(videoRef.current, (result, _err, controls) => {
            if (!active) { controls.stop(); return; }
            if (result) hit(result.getText());
          });
        })
        .then((controls) => {
          if (controls) zxingControls = !active ? (controls.stop(), undefined) : controls;
        })
        .catch(() => setError("Couldn't start the barcode scanner. Try Photo or Type it."));
    }

    return () => {
      active = false;
      if (intervalId) window.clearInterval(intervalId);
      zxingControls?.stop();
    };
  }, [open, mode, phase, status, videoRef, onBarcode]);

  const setServings = (id: string, delta: number) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, servings: Math.max(0.5, Math.round((f.servings + delta) * 2) / 2) } : f)));
  const setGrams = (id: string, grams: number) =>
    setFoods((prev) =>
      prev.map((f) => {
        if (f.id !== id || !f.per100) return f;
        const g = Math.max(5, Math.min(2000, Math.round(grams)));
        const k = g / 100;
        return {
          ...f,
          grams: g,
          portionSet: true,
          ...(f.range && f.grams > 0 ? { range: { ...f.range, low: Math.round(f.range.low * (g / f.grams)), high: Math.round(f.range.high * (g / f.grams)) } } : {}),
          calories: Math.round(f.per100.calories * k),
          protein: Math.round(f.per100.protein * k),
          carbs: Math.round(f.per100.carbs * k),
          fat: Math.round(f.per100.fat * k),
        };
      }),
    );

  const editMacro = (id: string, key: "calories" | "protein" | "carbs" | "fat", val: number) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, [key]: Math.max(0, val), ...(key === "calories" ? { edited: true, caloriesIncomplete: false } : {}) } : f)));
  const setName = (id: string, name: string) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
  const lookUpAgain = async (f: EditableFood) => {
    const name = f.name.trim();
    if (name.length < 2) return;
    setLookingUp(f.id);
    setError(null);
    try {
      const { item } = await lookupFoodData(name, f.grams);
      if (!item?.evidence || !item.grams) {
        setError(`No food database lists "${name}". Try a simpler name or edit the numbers yourself.`);
        return;
      }
      const found = item.evidence;
      const next = toEditable(item, menu);
      setFoods((prev) => prev.map((food) => (food.id !== f.id ? food : {
        ...food,
        calories: next.calories, protein: next.protein, carbs: next.carbs, fat: next.fat,
        grams: next.grams, per100: next.per100, match: next.match,
        lookedUpName: name, edited: false, grounded: true, confidence: undefined, range: undefined,
        evidence: { ...f.evidence, ...found, photos: f.evidence?.photos ?? 0, grams: f.evidence?.grams ?? found.grams, confidence: undefined },
      })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed.");
    } finally {
      setLookingUp(null);
    }
  };
  const setQty = (id: string, qty: string) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, qty } : f)));
  const setPrice = (id: string, price: number) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, price: Math.max(0, price) } : f)));
  const setFunding = (id: string, funding: FoodFundingSource) =>
    setFoods((prev) => prev.map((f) => (f.id === id ? { ...f, funding } : f)));
  const removeFood = (id: string) => setFoods((prev) => prev.filter((f) => f.id !== id));
  const addManualFood = () => setFoods((prev) => [...prev, blankFood()]);

  const combineAll = () =>
    setFoods((prev) => {
      if (prev.length < 2) return prev;
      const sum = prev.reduce(
        (a, f) => ({
          calories: a.calories + f.calories * f.servings,
          protein: a.protein + f.protein * f.servings,
          carbs: a.carbs + f.carbs * f.servings,
          fat: a.fat + f.fat * f.servings,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 },
      );
      const totalGrams = prev.every((f) => f.grams > 0)
        ? prev.reduce((g, f) => g + f.grams * f.servings, 0)
        : 0;
      const ranges = prev.map((f) => ({ f, range: rangeOf(f) }));
      const range = ranges.some((r) => r.range)
        ? {
            low: Math.round(ranges.reduce((t, { f, range: r }) => t + (r?.low ?? f.calories) * f.servings, 0)),
            high: Math.round(ranges.reduce((t, { f, range: r }) => t + (r?.high ?? f.calories) * f.servings, 0)),
            verdict: overallVerdict(ranges.flatMap(({ f, range: r }) => (r ? [{ calories: f.calories * f.servings, verdict: r.verdict }] : []))),
          }
        : undefined;
      const names = prev.map((f) => f.name).filter(Boolean);
      const name = names.length <= 2 ? names.join(" + ") : `${names.slice(0, 2).join(", ")} +${names.length - 2} more`;
      haptic("medium");
      return [{
        id: nextId(),
        name: name || "Combined meal",
        calories: Math.round(sum.calories),
        protein: Math.round(sum.protein),
        carbs: Math.round(sum.carbs),
        fat: Math.round(sum.fat),
        servings: 1,
        qty: "",
        grams: Math.round(totalGrams),
        per100:
          totalGrams > 0
            ? {
                calories: (sum.calories / totalGrams) * 100,
                protein: (sum.protein / totalGrams) * 100,
                carbs: (sum.carbs / totalGrams) * 100,
                fat: (sum.fat / totalGrams) * 100,
              }
            : null,
        servingDescription: `${prev.length} items combined`,
        match: null,
        locationName: "Scan",
        locationId: "scan",
        price: prev.reduce((s, f) => s + f.price * f.servings, 0),
        funding: prev.find((f) => f.funding !== "unknown")?.funding ?? "unknown",
        isCustom: true,
        ...(range ? { range } : {}),
        ...(prev.some((f) => f.caloriesIncomplete) ? { caloriesIncomplete: true } : {}),
      }];
    });

  const mealTotal = foods.reduce(
    (a, f) => ({
      calories: a.calories + f.calories * f.servings,
      protein: a.protein + f.protein * f.servings,
      carbs: a.carbs + f.carbs * f.servings,
      fat: a.fat + f.fat * f.servings,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

  const rated = foods.flatMap((f) => {
    const range = rangeOf(f);
    return range ? [{ calories: f.calories * f.servings, verdict: range.verdict }] : [];
  });
  const mealRange = rated.length > 0 ? {
    low: foods.reduce((sum, f) => sum + (rangeOf(f)?.low ?? f.calories) * f.servings, 0),
    high: foods.reduce((sum, f) => sum + (rangeOf(f)?.high ?? f.calories) * f.servings, 0),
    verdict: overallVerdict(rated),
  } : null;

  const setCampusItem = (id: string, item: FlatMenuItem, selection: MealSelection) => {
    const entry = buildLogEntry(item, selection);
    setFoods((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        return {
          ...f,
          name: entry.name,
          calories: Math.round(entry.calories),
          protein: Math.round(entry.protein_grams),
          carbs: Math.round(entry.carbs_grams ?? 0),
          fat: Math.round(entry.fat_grams ?? 0),
          locationName: entry.location_name,
          locationId: entry.location_id,
          price: entry.price,
          isCustom: false,
          servings: 1,
          grams: 0,
          per100: null,
          choices: entry.selections ? { text: entry.description, selections: entry.selections } : undefined,
          caloriesIncomplete: entry.calories_incomplete,
          match: null,
          evidence: undefined,
          range: undefined,
        };
      }),
    );
  };

  const applyCampus = (f: EditableFood) => {
    if (!f.match) return;
    if (needsChoices(f.match)) setChoosing({ foodId: f.id, item: f.match });
    else setCampusItem(f.id, f.match, EMPTY_SELECTION);
  };

  const logAll = useCallback(async () => {
    if (!handle) { onLogged?.("Sign in to log meals."); return; }
    if (foods.length === 0) return;
    setLogging(true);
    try {
      for (const f of foods) {
        const m = f.servings;
        const range = rangeOf(f);
        await logFoodItem(handle.db, handle.uid, day, {
          name: f.name,
          description: f.choices ? f.choices.text : [f.servingDescription, "scanned", range ? `likely ${Math.round(range.low * m)} to ${Math.round(range.high * m)} kcal` : ""].filter(Boolean).join(" · "),
          calories: Math.round(f.calories * m),
          protein_grams: Math.round(f.protein * m),
          carbs_grams: Math.round(f.carbs * m),
          fat_grams: Math.round(f.fat * m),
          price: Math.round(f.price * m * 100) / 100,
          location_id: f.locationId,
          location_name: f.locationName,
          is_custom: f.isCustom,
          funding_source: f.funding,
          ...(f.choices ? { selections: f.choices.selections.map((choice) => ({ ...choice, quantity: choice.quantity * m })) } : {}),
          ...(f.caloriesIncomplete ? { calories_incomplete: true } : {}),
        });
      }
      haptic("medium");
      onLogged?.(`Logged ${foods.length} item${foods.length > 1 ? "s" : ""} ✓`);
      onClose();
    } catch {
      setError("Couldn't log. Check your connection.");
    } finally {
      setLogging(false);
    }
  }, [handle, foods, day, onLogged, onClose]);

  const addAllToPantry = useCallback(async () => {
    if (!handle) { onAddedToPantry?.("Sign in to save your pantry."); return; }
    const items = foods.filter((f) => f.name.trim());
    if (items.length === 0) return;
    setLogging(true);
    try {
      for (const f of items) {
        await savePantryItem(handle.db, handle.uid, {
          name: f.name.trim(),
          ...(f.qty.trim() ? { quantity: f.qty.trim() } : {}),
          category: "other",
        });
      }
      haptic("medium");
      onAddedToPantry?.(`Added ${items.length} to your pantry ✓`);
      onClose();
    } catch {
      setError("Couldn't save. Check your connection.");
    } finally {
      setLogging(false);
    }
  }, [handle, foods, onAddedToPantry, onClose]);

  if (!open) return null;

  const cameraMode = mode === "photo" || mode === "barcode";

  return (
    <Portal>
    <div className="fixed inset-0 z-[80] flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
        <h2 className="flex items-center gap-2 font-display text-[16px] font-extrabold text-white">
          <Sparkles className="size-4 text-accent" /> {pantryMode ? "Scan your pantry" : "Scan a meal"}
        </h2>
        <button onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-white/10 text-white">
          <X className="size-5" />
        </button>
      </div>

      <div className="mx-4 mb-3 flex gap-1 rounded-[14px] bg-white/20 p-1">
        {([["photo", "Photo", Camera], ["barcode", "Barcode", Barcode], ["search", "Search", Search], ["text", "Type", Keyboard]] as const).map(
          ([m, label, Icon]) => (
            <button
              key={m}
              onClick={() => { setMode(m); setPhase("capture"); setError(null); haptic("light"); }}
              className={`flex flex-1 items-center justify-center gap-1 rounded-[10px] py-2 text-[11px] font-extrabold transition ${
                mode === m ? "bg-white text-ink shadow-sm" : "text-white"
              }`}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ),
        )}
      </div>

      <div className="relative flex-1 overflow-hidden">
        {cameraMode && phase === "capture" && (
          <div className="absolute inset-0">
            <video ref={videoRef} playsInline muted className="size-full object-cover" />
            {mode === "barcode" && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="h-28 w-3/4 rounded-[18px] border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                <p className="absolute bottom-[18%] text-[13px] font-semibold text-white/90">Point at a barcode</p>
              </div>
            )}
            {status === "starting" && (
              <div className="absolute inset-0 grid place-items-center text-white/80">
                <Loader2 className="size-6 animate-spin" />
              </div>
            )}
            {(status === "denied" || status === "unsupported") && (
              <div className="absolute inset-0 grid place-items-center px-8 text-center">
                <div>
                  <p className="text-[14px] font-bold text-white">
                    {status === "denied" ? "Camera access blocked" : "Camera unavailable"}
                  </p>
                  <p className="mt-1 text-[12px] text-white/70">{mode === "photo" ? "Attach photos you already took, or describe the meal." : "Describe the meal instead."}</p>
                  <div className="mt-4 flex justify-center gap-2">
                    {mode === "photo" && (
                      <button onClick={() => fileRef.current?.click()} className="press rounded-full bg-accent px-4 py-2 text-[13px] font-bold text-accent-contrast">
                        Attach photos
                      </button>
                    )}
                    <button onClick={() => { setMode("text"); }} className="press rounded-full bg-white/20 px-4 py-2 text-[13px] font-bold text-white">
                      Type it
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {mode === "search" && phase === "capture" && (
          <div className="absolute inset-0 flex flex-col bg-bg px-5 py-5">
            <p className="text-[13px] text-ink-soft">Search branded and generic foods.</p>
            <form onSubmit={(e) => { e.preventDefault(); onSearch(); }} className="relative mt-3">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                autoFocus
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="e.g. chicken biryani, oat milk, Clif bar"
                className="w-full rounded-[14px] border border-line bg-surface-2 py-2.5 pl-9 pr-3 text-[14px] text-ink outline-none focus:border-accent"
              />
            </form>
            <button
              onClick={onSearch}
              disabled={searchQ.trim().length < 2 || searching}
              className="press mt-2 rounded-[14px] bg-accent py-2.5 text-[13px] font-bold text-accent-contrast disabled:opacity-50"
            >
              {searching ? "Searching…" : "Search foods"}
            </button>
            <div className="thin-scrollbar mt-3 flex flex-1 flex-col gap-2 overflow-y-auto">
              {searchResults.map((f, i) => (
                <button
                  key={i}
                  onClick={() => pickSearchResult(f)}
                  className="glass-panel flex items-center gap-3 rounded-[14px] p-3 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold text-ink">{f.name}{f.brand ? <span className="text-ink-faint"> · {f.brand}</span> : null}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-soft">
                      <span className="flex items-center gap-0.5"><Flame className="size-3 text-flame" />{Math.round(f.calories)}</span>
                      <span>{Math.round(f.protein)}g P</span>
                      {f.servingDescription && <span className="truncate text-ink-faint">· {f.servingDescription}</span>}
                    </p>
                  </div>
                  <Plus className="size-4 shrink-0 text-accent" />
                </button>
              ))}
              {!searching && searchQ.trim().length >= 2 && searchResults.length === 0 && (
                <p className="py-6 text-center text-[12px] text-ink-soft">No matches. Try the Type-it mode to estimate it.</p>
              )}
            </div>
          </div>
        )}

        {mode === "text" && phase === "capture" && (
          <div className="absolute inset-0 flex flex-col gap-3 bg-bg px-5 py-5">
            <p className="text-[13px] text-ink-soft">Describe what you ate and we’ll estimate the nutrition.</p>
            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              maxLength={400}
              placeholder="e.g. grilled chicken bowl with rice, black beans, and salsa"
              className="w-full resize-none rounded-[14px] border border-line bg-surface-2 px-3.5 py-3 text-[14px] text-ink outline-none focus:border-accent"
            />
            <button
              onClick={onAnalyzeText}
              disabled={text.trim().length < 2}
              className="press rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
            >
              Analyze
            </button>
          </div>
        )}

        {phase === "loading" && (
          <div className="absolute inset-0 grid place-items-center bg-bg">
            <div className="text-center">
              <Loader2 className="mx-auto size-7 animate-spin text-accent" />
              <p className="mt-3 text-[13px] font-semibold text-ink-soft">Reading your meal and checking food databases…</p>
            </div>
          </div>
        )}

        {phase === "results" && (
          <div className="thin-scrollbar absolute inset-0 overflow-y-auto bg-bg px-4 py-4">
            <div className="flex flex-col gap-3">
              {pantryMode && foods.length > 0 && (
                <div className="rounded-[16px] bg-accent-soft px-4 py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-accent-ink">Found {foods.length} item{foods.length > 1 ? "s" : ""}</p>
                  <p className="mt-0.5 text-[12px] text-ink-soft">Check the names and amounts, then add them to your pantry. You can change portions later.</p>
                </div>
              )}
              {!pantryMode && foods.length > 0 && (
                <div className="rounded-[16px] bg-accent-soft px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-accent-ink">
                      Meal total{foods.length > 1 ? ` · ${foods.length} items` : ""}
                    </span>
                    <span className="font-display text-[20px] font-extrabold text-ink">{Math.round(mealTotal.calories)}<span className="text-[11px] font-bold text-ink-faint"> kcal</span></span>
                  </div>
                  {mealRange && (
                    <div className="mt-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-ink">Likely {Math.round(mealRange.low)} to {Math.round(mealRange.high)} kcal</span>
                        <VerdictChip verdict={mealRange.verdict} />
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-ink-soft">{VERDICT_TEXT[mealRange.verdict]}</p>
                    </div>
                  )}
                  <div className="mt-1 flex gap-3 text-[12px] font-semibold text-ink-soft">
                    <span className="text-protein">{Math.round(mealTotal.protein)}g P</span>
                    <span className="text-carbs">{Math.round(mealTotal.carbs)}g C</span>
                    <span className="text-fat">{Math.round(mealTotal.fat)}g F</span>
                  </div>
                  {foods.length > 1 && (
                    <button
                      onClick={combineAll}
                      className="press mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-[10px] bg-accent py-2 text-[12px] font-bold text-accent-contrast"
                    >
                      <Combine className="size-3.5" /> Combine into one item
                    </button>
                  )}
                </div>
              )}
              {!pantryMode && dietaryAssessment?.status === "blocked" && (
                <div role="alert" className="rounded-[16px] border border-danger/30 bg-danger/10 px-4 py-3">
                  <p className="flex items-center gap-2 text-[12px] font-bold text-danger">
                    <AlertTriangle className="size-4 shrink-0" /> This breaks one of your food rules
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                    {dietaryAssessment.reasons.join(" · ")}. Log it anyway if you ate it, so your history stays accurate.
                  </p>
                </div>
              )}
              {!pantryMode && dietaryAssessment?.status === "unknown" && (
                <div role="status" className="rounded-[16px] border border-line bg-surface-2 px-4 py-3">
                  <p className="flex items-center gap-2 text-[12px] font-bold text-ink">
                    <AlertTriangle className="size-4 shrink-0 text-ink-faint" /> We can't tell if this fits your rules
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                    Check the ingredients before you eat. You can still log it either way.
                  </p>
                </div>
              )}
              {error && <p role="alert" className="rounded-[14px] bg-danger/10 px-4 py-2.5 text-[12px] font-semibold text-danger">{error}</p>}
              {lastScan?.kind === "photos" && photos.length > 0 && (
                <div className="glass-panel flex items-center gap-3 rounded-[18px] p-3">
                  <div className="flex shrink-0 gap-1.5">
                    {photos.map((photo, i) => (
                      <img key={i} src={photo} alt={`Meal photo ${i + 1}`} className="size-12 rounded-[10px] object-cover" />
                    ))}
                  </div>
                  {photos.length < MAX_PHOTOS && (
                    <button onClick={addAngle} className="press flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-surface-2 px-2 py-2.5 text-[12px] font-bold text-accent-ink">
                      <ImagePlus className="size-3.5 shrink-0" /> Add {pantryMode ? "photo" : "angle"}
                    </button>
                  )}
                </div>
              )}
              {lastScan && (
                <div className="glass-panel rounded-[18px] p-3.5">
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                    <MessageSquarePlus className="size-3.5 text-accent" /> Add context &amp; refine
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    Say what&apos;s missing, wrong, or a different size. Everything else on your list stays as it is.
                  </p>
                  <div role="status" ref={statusRef} className="scroll-my-4">
                    {refined && refined.changes.length > 0 && (
                      <div className="mt-2.5 rounded-[12px] bg-success/15 px-3 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 pt-1 text-[12px] font-bold text-ink">Updated for “{refined.note}”</p>
                          <button onClick={undoRefine} className="shrink-0 px-1.5 py-1 text-[12px] font-bold text-accent-ink underline">Undo</button>
                        </div>
                        <ul className="mt-0.5 flex flex-col gap-0.5 pb-1">
                          {refined.changes.map((change) => (
                            <li key={`${change.kind}-${change.id}`} className="text-[12px] text-ink">
                              <b className="font-bold">{CHANGE_LABEL[change.kind]}:</b> {change.name}{change.detail ? ` (${change.detail})` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {refined && refined.changes.length === 0 && (
                      <p className="mt-2.5 rounded-[12px] bg-warning/15 px-3 py-2 text-[12px] text-ink">
                        Nothing changed for “{refined.note}”. Name the food and the amount, like “add 150 g of fries”.
                      </p>
                    )}
                  </div>
                  <input
                    ref={noteRef}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void onRefine(); }}
                    maxLength={160}
                    disabled={refining}
                    aria-label="What to change"
                    placeholder="e.g. add a side of fries, no beans, the rice was 2 cups"
                    className="mt-2 w-full rounded-[12px] border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none focus:border-accent disabled:opacity-60"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(pantryMode ? ["Add ", "Remove "] : ["Larger portion", "Smaller portion", "Add a side of ", "No oil or butter", "Extra sauce", "Half eaten"]).map((chip) => (
                      <button
                        key={chip}
                        onClick={() => appendContext(chip)}
                        disabled={refining}
                        className="press rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink-soft active:bg-surface-3"
                      >
                        + {chip.trim()}{chip.endsWith(" ") ? "…" : ""}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => void onRefine()}
                    disabled={refining || note.trim().length < 2 || /\b(of|add|remove)$/i.test(note.trim())}
                    className="press mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-accent py-2 text-[12px] font-bold text-accent-contrast disabled:opacity-50"
                  >
                    {refining
                      ? <><Loader2 className="size-3.5 animate-spin" /> Updating your list…</>
                      : <><Sparkles className="size-3.5" /> Refine with this context</>}
                  </button>
                </div>
              )}
              <div aria-busy={refining} inert={refining} className={`flex flex-col gap-3 transition-opacity ${refining ? "opacity-50" : ""}`}>
              {foods.map((f) => {
                if (pantryMode) {
                  return (
                    <div key={f.id} className={`${refined?.changes.some((item) => item.id === f.id) ? "ring-2 ring-success/60" : ""} glass-panel flex items-center gap-2 rounded-[16px] p-3`}>
                      <div className="min-w-0 flex-1">
                        <input
                          value={f.name}
                          onChange={(e) => setName(f.id, e.target.value)}
                          placeholder="Item name"
                          className="w-full bg-transparent font-display text-[14px] font-extrabold text-ink outline-none placeholder:text-ink-faint"
                        />
                        <input
                          value={f.qty}
                          onChange={(e) => setQty(f.id, e.target.value)}
                          placeholder="Quantity (optional), e.g. 2 cans, half a bag"
                          className="mt-0.5 w-full bg-transparent text-[12px] text-ink-soft outline-none placeholder:text-ink-faint"
                        />
                      </div>
                      <button onClick={() => removeFood(f.id)} aria-label="Remove" className="grid size-7 shrink-0 place-items-center rounded-full text-ink-faint hover:text-danger"><Trash2 className="size-3.5" /></button>
                    </div>
                  );
                }
                const m = f.servings;
                const assessment = assessFood(f);
                const change = refined?.changes.find((item) => item.id === f.id);
                return (
                  <div key={f.id} className={`glass-panel rounded-[18px] p-3.5 ${change ? "ring-2 ring-success/60" : ""}`}>
                    {change && (
                      <p className="mb-1 text-[11px] font-bold text-success">{CHANGE_LABEL[change.kind]}{change.detail ? ` · ${change.detail}` : ""}</p>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <input
                          value={f.name}
                          onChange={(e) => setName(f.id, e.target.value)}
                          placeholder="Food name"
                          className="w-full truncate bg-transparent font-display text-[15px] font-extrabold text-ink outline-none placeholder:text-ink-faint"
                        />
                        <p className="mt-0.5 text-[11px] text-ink-faint">
                          {f.isCustom ? (f.servingDescription || "Estimated") : f.locationName}
                          {!f.isCustom && f.price > 0 ? ` · $${f.price.toFixed(2)}` : ""}
                          {f.isCustom ? (f.grounded ? " · matched to food data" : f.edited ? " · edited by you" : " · estimated") : ""}
                          {f.price > 0 && f.isCustom ? ` · $${f.price.toFixed(2)}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => saveToInventory(f)}
                          aria-label="Save to My foods"
                          title="Save to My foods"
                          className={`grid size-7 place-items-center rounded-full ${savedIds[f.id] ? "text-accent" : "text-ink-faint hover:text-accent"}`}
                        >
                          <Bookmark className={`size-3.5 ${savedIds[f.id] ? "fill-accent" : ""}`} />
                        </button>
                        <button onClick={() => removeFood(f.id)} className="grid size-7 place-items-center rounded-full text-ink-faint hover:text-danger">
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {f.evidence && f.name.trim().length > 1 && f.name.trim() !== f.lookedUpName && (
                      <button
                        onClick={() => void lookUpAgain(f)}
                        disabled={lookingUp !== null}
                        className="press mt-2 flex w-full items-center justify-center gap-1.5 rounded-[10px] bg-accent px-2.5 py-2 text-[11px] font-bold text-accent-contrast disabled:opacity-60"
                      >
                        <RefreshCw className={`size-3 shrink-0 ${lookingUp === f.id ? "animate-spin" : ""}`} />
                        <span className="truncate">{lookingUp === f.id ? "Looking it up…" : `Update calories for ${f.name.trim()}`}</span>
                      </button>
                    )}

                    {f.choices && <p className="mt-1.5 text-[12px] text-ink-soft">{f.choices.text}</p>}
                    {f.caloriesIncomplete && (
                      <p className="mt-1 text-[11px] font-semibold text-ink-soft">
                        ≥ {Math.round(f.calories)} kcal. UW doesn&apos;t publish calories for part of this meal.
                      </p>
                    )}

                    {f.match && (
                      <button
                        onClick={() => applyCampus(f)}
                        className="press mt-2 flex w-full items-center gap-1.5 rounded-[10px] bg-accent-soft px-2.5 py-1.5 text-left text-[11px] font-semibold text-accent-ink"
                      >
                        <MapPin className="size-3 shrink-0" />
                        <span className="flex-1 truncate">
                          Also at {f.match.location_name}{startingPrice(f.match) > 0 ? ` · ${priceLabel(f.match)}` : ""}. {needsChoices(f.match) ? "Pick your options" : <>Use the menu&apos;s nutrition</>}
                        </span>
                      </button>
                    )}

                    {f.per100 ? (
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">How much</span>
                        <div className="flex items-center gap-2">
                          <button onClick={() => setGrams(f.id, f.grams - 10)} aria-label="Less" className="press grid size-7 place-items-center rounded-full bg-surface-2 text-ink"><Minus className="size-3.5" /></button>
                          <span className="flex items-baseline">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={f.grams}
                              onChange={(e) => setGrams(f.id, Number(e.target.value) || 0)}
                              className="w-12 bg-transparent text-center text-[15px] font-bold text-ink outline-none"
                            />
                            <span className="text-[11px] font-bold text-ink-faint">g</span>
                          </span>
                          <button onClick={() => setGrams(f.id, f.grams + 10)} aria-label="More" className="press grid size-7 place-items-center rounded-full bg-surface-2 text-ink"><Plus className="size-3.5" /></button>
                        </div>
                      </div>
                    ) : (
                    <div className="mt-2.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Servings</span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setServings(f.id, -0.5)} className="press grid size-7 place-items-center rounded-full bg-surface-2 text-ink"><Minus className="size-3.5" /></button>
                        <span className="w-9 text-center text-[14px] font-bold text-ink">{m}</span>
                        <button onClick={() => setServings(f.id, +0.5)} className="press grid size-7 place-items-center rounded-full bg-surface-2 text-ink"><Plus className="size-3.5" /></button>
                      </div>
                    </div>
                    )}

                    <div className="mt-2.5 grid grid-cols-4 gap-2">
                      {([["calories", "kcal", "text-flame"], ["protein", "P", "text-protein"], ["carbs", "C", "text-carbs"], ["fat", "F", "text-fat"]] as const).map(
                        ([key, label, color]) => (
                          <label key={key} className="rounded-[12px] bg-surface-2 px-2 py-1.5 text-center">
                            <input
                              type="number"
                              inputMode="numeric"
                              value={f[key]}
                              onChange={(e) => editMacro(f.id, key, Math.round(Number(e.target.value) || 0))}
                              className={`w-full bg-transparent text-center font-display text-[15px] font-extrabold outline-none ${color}`}
                            />
                            <span className="block text-[9px] font-bold uppercase text-ink-faint">{label}</span>
                          </label>
                        ),
                      )}
                    </div>
                    {f.evidence && assessment && (
                      <EstimateCheck assessment={assessment} evidence={f.evidence} grams={f.grams} portionSet={Boolean(f.portionSet)} />
                    )}
                    {m !== 1 && (
                      <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] font-semibold text-ink-soft">
                        <Flame className="size-3 text-flame" /> {Math.round(f.calories * m)} kcal total · {Math.round(f.protein * m)}g protein
                      </p>
                    )}

                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <label className="text-[10px] font-bold uppercase tracking-wide text-ink-faint">
                        Price
                        <div className="mt-1 flex items-center rounded-[10px] border border-line bg-surface-2 px-2.5">
                          <span className="text-[13px] text-ink-faint">$</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step={0.01}
                            value={f.price || ""}
                            onChange={(e) => setPrice(f.id, Number(e.target.value) || 0)}
                            placeholder="0.00"
                            className="w-full bg-transparent py-2 pl-1 text-[13px] font-semibold text-ink outline-none"
                          />
                        </div>
                      </label>
                      <label className="text-[10px] font-bold uppercase tracking-wide text-ink-faint">
                        Paid with
                        <select
                          value={f.funding}
                          onChange={(e) => setFunding(f.id, e.target.value as FoodFundingSource)}
                          className="mt-1 w-full rounded-[10px] border border-line bg-surface-2 px-2.5 py-2 text-[13px] normal-case text-ink outline-none"
                        >
                          <option value="unknown">Not tracked</option>
                          <option value="dining_plan">Dining Plan</option>
                          <option value="husky_card">Husky Card</option>
                          <option value="personal">Personal</option>
                        </select>
                      </label>
                    </div>
                  </div>
                );
              })}
              </div>

              {!pantryMode && ingredients.length > 0 && (
                <div className="glass-panel rounded-[16px] p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Ingredients</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ingredients.map((ing) => (
                      <span key={ing} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">{ing}</span>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={addManualFood}
                className="press flex items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-accent/40 py-2.5 text-[13px] font-bold text-accent-ink"
              >
                <Plus className="size-3.5" /> Add an item manually
              </button>
              <button
                onClick={() => { setPhase("capture"); setFoods([]); setIngredients([]); setPhotos([]); setNote(""); setApplied([]); setRefined(null); setError(null); }}
                className="press flex items-center justify-center gap-1.5 rounded-[14px] bg-surface-2 py-2.5 text-[13px] font-bold text-ink-soft"
              >
                <RotateCcw className="size-3.5" /> Scan again
              </button>
              <div className="h-24" />
            </div>
          </div>
        )}

        {error && phase !== "results" && (
          <div className="absolute inset-x-4 bottom-28 rounded-[12px] bg-ink/90 px-4 py-2.5 text-center text-[12px] font-semibold text-surface">
            {error}
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        className="hidden"
        onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void onPickFiles(files); }}
      />

      {cameraMode && phase === "capture" && mode === "photo" && (
        <div className="flex flex-col items-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-4">
          <div className="flex w-full items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 backdrop-blur-md">
            <MessageSquarePlus className="size-4 shrink-0 text-white/70" />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={160}
              placeholder="Add details: portion size, no oil, sauce"
              className="w-full bg-transparent text-[13px] text-white outline-none placeholder:text-white/50"
            />
            {note && (
              <button onClick={() => setNote("")} aria-label="Clear context" className="shrink-0 text-white/60">
                <X className="size-4" />
              </button>
            )}
          </div>
          {photos.length > 0 && (
            <div className="flex w-full items-center gap-2">
              {photos.map((photo, i) => (
                <div key={i} className="relative shrink-0">
                  <img src={photo} alt={`Photo ${i + 1}`} className="size-14 rounded-[12px] border-2 border-white/70 object-cover" />
                  <button onClick={() => setPhotos((prev) => prev.filter((_, index) => index !== i))} aria-label={`Remove photo ${i + 1}`} className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-black text-white ring-1 ring-white/60">
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              <p className="min-w-0 flex-1 text-[11px] leading-snug text-white/75">
                {photos.length >= MAX_PHOTOS ? "That's the most one scan can use." : pantryMode ? "Add another shelf or bag if you need to." : photos.length === 1 ? "Add a side view to help judge how deep the food is." : "Add another angle or analyze these."}
              </p>
            </div>
          )}
          <div className="grid w-full grid-cols-3 items-center">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={importing || photos.length >= MAX_PHOTOS}
              className="press flex flex-col items-center gap-1 justify-self-start rounded-[14px] bg-white/15 px-3.5 py-2 text-[11px] font-bold text-white disabled:opacity-40"
            >
              {importing ? <Loader2 className="size-5 animate-spin" /> : <Images className="size-5" />} Attach
            </button>
            <button
              onClick={onShutter}
              disabled={status !== "active" || photos.length >= MAX_PHOTOS}
              aria-label="Take photo"
              className="press grid size-[68px] place-items-center justify-self-center rounded-full bg-white disabled:opacity-40"
            >
              <span className="size-14 rounded-full ring-4 ring-ink/20" />
            </button>
            <button
              onClick={onAnalyzePhotos}
              disabled={photos.length === 0 || importing}
              className="press justify-self-end rounded-[14px] bg-accent px-3.5 py-3 text-[12px] font-bold text-accent-contrast disabled:opacity-40"
            >
              Analyze{photos.length > 0 ? ` ${photos.length}` : ""}
            </button>
          </div>
          {photos.length === 0 && <p className="text-[11px] text-white/70">{pantryMode ? "Take or attach up to 4 photos" : "Fit the whole plate in. A fork or hand in frame helps with size."}</p>}
        </div>
      )}

      {phase === "results" && (
        <div className="px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          <button
            onClick={pantryMode ? addAllToPantry : logAll}
            disabled={logging || refining || foods.length === 0}
            className="press flex w-full items-center justify-center gap-2 rounded-[16px] bg-accent py-3.5 text-[15px] font-bold text-accent-contrast disabled:opacity-60"
          >
            {logging
              ? <><Check className="size-4" /> {pantryMode ? "Adding…" : "Logging…"}</>
              : <><Plus className="size-4" strokeWidth={2.5} /> {pantryMode ? "Add" : "Log"} {foods.length} item{foods.length > 1 ? "s" : ""}{pantryMode ? " to pantry" : ""}</>}
          </button>
        </div>
      )}
    </div>
    <MealDetailSheet
      item={choosing?.item ?? null}
      onClose={() => setChoosing(null)}
      onLog={(item, selection) => {
        if (choosing) setCampusItem(choosing.foodId, item, selection);
        setChoosing(null);
      }}
      allItems={menu}
      actionLabel="Use these choices"
    />
    </Portal>
  );
}

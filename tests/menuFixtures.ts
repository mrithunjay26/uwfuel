import type { DiningMenuLocation } from "@/lib/firebase/dining";

export const CANTINA: DiningMenuLocation = {
  updated_at: "2026-12-15T17:00:00Z",
  categories: {
    burritos: {
      category_name: "Burritos",
      menu_name: "Lunch & Dinner",
      schedule_text: "12:00 AM - 11:59 PM",
      role: "main",
      sequence: 1,
      items: {
        burrito: {
          name: "Cantina Burrito",
          description: "Flour tortilla with rice and your choice of fillings",
          price: 7.99,
          calories: 790,
          protein_grams: 24,
          ingredients: [],
          allergens: ["Wheat"],
          sequence: 1,
          option_group_ids: ["protein", "beans", "toppings", "remove", "retired"],
        },
      },
    },
    drinks: {
      category_name: "Bottled Drinks",
      schedule_text: "12:00 AM - 11:59 PM",
      role: "beverage",
      sequence: 9,
      items: {
        water: { name: "Bottled Water", description: "", price: 2.49, calories: 0, protein_grams: 0, ingredients: [], allergens: [] },
      },
    },
  },
  option_groups: {
    protein: {
      name: "Cantina Protein Option", prompt: "Choose a Protein", kind: "protein",
      required: false, min: 0, max: 1, allow_repeat: false,
      options: [
        { id: 1, name: "Grilled Chicken", price_delta: 4, calories: 140, protein_grams: 26 },
        { id: 2, name: "Sofritas", price_delta: 3.5, calories: 150, allergens: ["Soy"] },
      ],
    },
    beans: {
      name: "Cantina Beans Option", prompt: "Choose 1 Beans", kind: "base",
      required: true, min: 1, max: 1, allow_repeat: false,
      options: [
        { id: 3, name: "Black Beans", price_delta: 0, calories: 0 },
        { id: 4, name: "No Beans", price_delta: 0, calories: 0 },
      ],
    },
    toppings: {
      name: "Cantina Toppings", prompt: "Add Toppings", kind: "topping",
      required: false, min: 0, max: 2, allow_repeat: false,
      options: [
        { id: 5, name: "Guacamole", price_delta: 2.59 },
        { id: 6, name: "Sour Cream", price_delta: 0.99, calories: 60, allergens: ["Milk"] },
        { id: 7, name: "Lettuce", price_delta: 0, calories: 5 },
      ],
    },
    remove: {
      name: "Cantina Remove", prompt: "Leave Out", kind: "removal",
      required: false, min: 0, max: 1, allow_repeat: false,
      options: [{ id: 8, name: "No Rice", price_delta: 0, calories: 0 }],
    },
  },
};

export const GLOBAL_STATION: DiningMenuLocation = {
  updated_at: "2026-12-15T17:00:00Z",
  categories: {
    a_sides: {
      category_name: "Sides",
      menu_name: "Lunch & Dinner",
      schedule_text: "12:00 AM - 11:59 PM",
      role: "side",
      sequence: 3,
      items: {
        broccoli: { name: "Roasted Broccoli", description: "", price: 3.29, calories: 90, protein_grams: 4, ingredients: [], allergens: [], component: "vegetable" },
        rice: { name: "Saffron Rice", description: "", price: 2.79, calories: 210, protein_grams: 4, ingredients: [], allergens: [], component: "starch" },
        hummus: { name: "Hummus", description: "", price: 1.99, calories: 80, protein_grams: 3, ingredients: [], allergens: ["Sesame"], component: "sauce" },
        falafel: { name: "Falafel", description: "", price: 4.49, calories: 0, protein_grams: 0, ingredients: [], allergens: [], component: "protein", calories_known: false },
      },
    },
    b_breakfast: {
      category_name: "Breakfast Plates",
      menu_name: "Breakfast",
      schedule_text: "Closed today",
      role: "main",
      sequence: 1,
      items: {
        scramble: { name: "Egg Scramble", description: "", price: 6.49, calories: 420, protein_grams: 24, ingredients: [], allergens: ["Eggs"] },
      },
    },
    c_global: {
      category_name: "Global",
      menu_name: "Lunch & Dinner",
      schedule_text: "12:00 AM - 11:59 PM",
      role: "main",
      sequence: 2,
      pair_with: ["a_sides", "missing"],
      items: {
        gyro: { name: "Beef Lamb Gyro", description: "Pita with tzatziki", price: 10.49, calories: 610, protein_grams: 32, ingredients: [], allergens: ["Wheat", "Milk"], sequence: 2 },
        teriyaki: { name: "Teriyaki Plate", description: "Chicken teriyaki", price: 11.29, calories: 520, protein_grams: 38, ingredients: [], allergens: ["Soy"], sequence: 1, option_group_ids: ["rice", "side"] },
        firecracker: { name: "Firecracker 2 Entrées", description: "", price: 12.99, calories: 200, protein_grams: 5, ingredients: [], allergens: [], sequence: 3, option_group_ids: ["entrees"] },
      },
    },
  },
  option_groups: {
    rice: {
      name: "Teriyaki Rice Option", prompt: "Choose 1 Rice", kind: "base",
      required: true, min: 1, max: 1, allow_repeat: false,
      options: [
        { id: 11, name: "Jasmine Rice", price_delta: 0, calories: 200, protein_grams: 4 },
        { id: 12, name: "Brown Rice", price_delta: 0.5, calories: 215, protein_grams: 5 },
      ],
    },
    side: {
      name: "Teriyaki Sides Option", prompt: "Choose 1 Sides", kind: "side",
      required: true, min: 1, max: 1, allow_repeat: false,
      options: [
        { id: 13, name: "Steamed Broccoli", price_delta: 0, calories: 40 },
        { id: 14, name: "Potstickers", price_delta: 1.5, calories: 180, allergens: ["Wheat", "Soy"] },
      ],
    },
    entrees: {
      name: "Firecracker Entree Option", prompt: "Choose 2 Entrées", kind: "entree",
      required: true, min: 2, max: 2, allow_repeat: true,
      options: [
        { id: 15, name: "Orange Chicken", price_delta: 0, calories: 380, protein_grams: 20 },
        { id: 16, name: "Mapo Tofu", price_delta: 0, calories: 260, protein_grams: 14, allergens: ["Soy"] },
        { id: 17, name: "Walnut Shrimp", price_delta: 2, calories: 410, protein_grams: 18, allergens: ["Shellfish", "Tree nuts"] },
      ],
    },
  },
};

export const CAFE: DiningMenuLocation = {
  updated_at: "2026-12-15T17:00:00Z",
  categories: {
    espresso: {
      category_name: "Espresso",
      menu_name: "All Day",
      schedule_text: "12:00 AM - 11:59 PM",
      role: "beverage",
      sequence: 1,
      items: {
        latte: {
          name: "Caffè Latte", description: "", price: 4.25, calories: 190, protein_grams: 12, ingredients: [], allergens: ["Milk"],
          sizes: [
            { id: 1, name: "12 oz", price: 4.25, calories: 190, protein_grams: 12 },
            { id: 2, name: "16 oz", price: 4.95, calories: 240, protein_grams: 16 },
            { id: 3, name: "20 oz", price: 5.45 },
          ],
        },
      },
    },
  },
};

export const LEGACY: DiningMenuLocation = {
  updated_at: "2026-10-01T17:00:00Z",
  categories: {
    grill: {
      category_name: "Grill",
      schedule_text: "12:00 AM - 11:59 PM",
      items: {
        burger: { name: "Cheeseburger", description: "Beef patty with cheese", price: 8.49, calories: 640, protein_grams: 34, ingredients: [], allergens: ["Milk", "Wheat"] },
      },
    },
  },
};

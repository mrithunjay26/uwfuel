# UW Fuel

UW Fuel is a nutrition and fitness app for University of Washington students. It reads the live campus dining menu, builds meal plans that fit your budget, logs your workouts, and charts your progress. You bring your own AI key, and you can bring your own database too.

Built with Next.js 16 (App Router and Turbopack), React 19, TypeScript, Tailwind CSS v4, Firebase, and Cohere.

## Contents

- [Why I built it](#why-i-built-it)
- [Features](#features)
- [How it fits together](#how-it-fits-together)
- [Privacy and security](#privacy-and-security)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [How the planner stays on budget](#how-the-planner-stays-on-budget)
- [How the scanner checks its numbers](#how-the-scanner-checks-its-numbers)
- [How moving a training day works](#how-moving-a-training-day-works)
- [Data sources](#data-sources)
- [Author](#author)
- [License and disclaimer](#license-and-disclaimer)

## Why I built it

Eating well on a student meal plan is hard. Dining dollars run out before the month does, it's never obvious what is open or what fits your macros, and most nutrition apps have never heard of a campus dining hall. UW Fuel works from the real Housing and Food Services menu, with its real prices and hours.

Each student uses their own AI key, so an extra user costs me nothing and nobody shares a quota.

## Features

### Dining

Browse today's menu by location, station, or category, with prices, calories, and estimated macros. Filter by diet, protein, or calories, then tap an item to log it. Pick a location to see its menus in order, with whatever is being served now at the top. Open and closed times follow Pacific time wherever you load the app from.

If a dish comes with choices, such as a size, a rice, toppings, or a side from the same station, you pick them before you log it. The calories, price, and allergens include what you picked. UW doesn't publish calories for everything, so a total that is missing some shows as "≥ 930 cal".

Items at venues that take online orders have a button that opens Dub Grub. If the scraper saved an `order_url` for the item, the button goes straight to it. Otherwise it opens the storefront and copies the item name for you to search.

There is also a dorm pantry that suggests recipes from what you have.

### Meal planner

The planner builds a day of meals from items on the menu, within a budget cap you set. Pin your class buildings and it suggests stops that fit your schedule, with Google Maps directions. To add a whole week of classes at once, paste them one per line (`CSE 142, MWF, 9:30-10:20, KNE 130`) or pick an `.ics` calendar file. Coordinates or a full Google Maps link can go at the end of a line. If a place isn't recognized, tick those classes and set the location from a building, the map, or coordinates. When the quarter ends, you can delete its classes in one step. You can save, edit, and reuse plans, and log any planned meal from the plan itself.

Nearby pick uses your location, with permission, to find one good item close to you that you can afford right now.

### Meal scanner

Take photos, attach ones you already have, or mix the two. One scan can use up to four photos, and a side view helps with how deep the food is.

Each item comes back with a likely calorie range, a verdict (sources agree, looks reasonable, or double-check), and a list of what each food database says for that portion. You can fix the grams, rename an item to look it up again, or add another angle. Barcodes, search, and typing a meal in work too.

If the scan got something wrong, tell it. "Add a side of fries, no beans" adds the fries, takes the beans off, and leaves the rest of your list alone. You see what changed and can undo it.

### Workouts

- Log weight and reps per set, with a calendar, personal records, and volume charts.
- Keep machine setup and form notes on an exercise. They show up every time that exercise does.
- Add optional exercises to a training day. They sit in their own section at the bottom of that day's log.
- Swap today for any day in your split, or for rest, and the days after it follow in order.
- Ask the AI trainer for a session from a library of 1,300+ exercises with animated demos, then send it to the logger.

### Progress

Charts for calories, macros, weight, and spending, plus a food journal you can edit.

UW Fuel installs to your home screen, sends meal reminders, and has light and dark themes. If the nav buttons feel small, pick Extra large under Customize. You can sign in with email or Google.

## How it fits together

It is one Next.js App Router project with three route groups:

| Route group | What is in it | Sign in |
| --- | --- | --- |
| `(public)` | Setup guide, terms, privacy | No |
| `(onboarding)` | Welcome, sign up, log in, key and database setup | Partly |
| `(app)` | Dashboard, menu, pantry, plan, chat, workout, log, progress, profile | Yes |

Menus and the exercise library live in a shared Firebase project that everyone can read. Your own data lives under your account in the shared project, or in your own Firebase project if you connect one.

Screens read the database through typed hooks over Firebase `onValue`, so they update as data changes. Chat, meal plans, and workouts call Cohere from your browser with your key. The meal scanner goes through the app's own `/api/nutrition/*` routes, because it also has to query the food databases.

## Privacy and security

- Your Cohere key and Firebase config are encrypted with AES-256-GCM before they are saved, and they are never written to `localStorage`.
- Security rules limit each account to its own data.
- Scan photos go to the AI provider that reads them. The food databases only get the food names or the barcode.
- Menus and exercises contain no personal data.

## Project structure

```
src/
  app/
    (public)/          Setup guide, terms, privacy
    (onboarding)/      Welcome, login, signup, key and database setup
    (app)/             Signed-in screens
    api/
      nutrition/       Meal scanner, food search, barcode lookup
      pantry/          Recipe and ingredient search
      secure/          Encrypts and decrypts saved keys
  components/
    app/               Feature components (sheets, maps, cards)
    docs/              Building blocks for the setup guide
    landing/           Landing page
    onboarding/        Key and database forms
    brand/ system/ ui/ Logo, app shell, design primitives
  lib/
    ai/                Cohere client
    db/                Paths, types, and write helpers
    dietary/           Allergy and diet checks
    hooks/             Data hooks over Firebase
    menu/              Menu parsing, dish choices, and totals
    nutrition/         Scan client and estimate checks
    offline/           Local cache and queued writes
    planner/           Meal plan generation
    schedule/          Class import, quarters, and day plans
    workout/           Plans, schedule shifts, exercise notes
tests/                 Unit tests for menus, dish choices, and class import
```

## Getting started

You need Node.js 20 or newer, a free [Cohere](https://cohere.com) account for the AI features, and a [Firebase](https://firebase.google.com) project with Authentication and Realtime Database turned on.

```bash
git clone https://github.com/mrithunjay26/uwfuel.git
cd uwfuel
npm install
cp .env.example .env.local
npm run dev
```

Fill in `.env.local`, open http://localhost:3000, and follow the setup guide in the app.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Builds for production |
| `npm run start` | Serves the production build |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs the unit tests |

## Configuration

### In the app

Go to Profile, then AI key, and paste your Cohere key. That unlocks chat, the meal planner, the workout generator, and photo scanning. To keep your data in your own Firebase project, go to Profile, then Data Storage. You can skip that step.

### On the server

| Variable | What it does |
| --- | --- |
| `NEXT_PUBLIC_DINING_*` | Connects to the shared Firebase project |
| `CONFIG_ENCRYPTION_KEY` | Encrypts saved keys. Users can't save a key without it |
| `NEXT_PUBLIC_SCAN_ENABLED` | Set to `true` to show the meal scanner |
| `FDC_API_KEY` | Free [USDA FoodData Central](https://fdc.nal.usda.gov/api-key-signup) key, used for food search and to check estimates |
| `VISION_PROVIDER` | Backup AI for scans when a user has no Cohere key or Cohere fails: `gemini`, `claude`, or `none` |
| `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | Key for whichever backup you chose |

The camera needs HTTPS or `localhost`. Attaching photos works without it.

## How the planner stays on budget

1. It loads today's menu with prices, calories, estimated macros, and open hours. A dish with required choices counts at the cheapest way to order it.
2. It sends Cohere your goal, diet, number of meals, budget cap, and that menu. The model may only pick listed items at their listed prices, and it should return fewer meals before it goes over the cap.
3. The app adds up the plan again from the real prices and flags it if it is over.

Prices are never changed to make a plan fit. If your target can't be met, the app says so.

## How the scanner checks its numbers

The AI names each food and estimates its weight as a range, using a fork, plate, or hand in the photo for scale. The app then looks up each food in several places:

- a built-in table of common foods
- USDA lab data
- USDA's food survey data
- the Canadian Nutrient File
- Open Food Facts, when the others have fewer than two exact matches

Calories come from the sources that agree with each other. One that is far off is marked and left out. The range you see combines the portion range with the spread between sources.

Food databases can confirm calories per gram. They can't confirm how much is on your plate, so check the grams, or add a side view if the portion looks wrong.

## How moving a training day works

Say your split is push, pull, legs and today is push. Change today to pull and tomorrow becomes legs. The app shows the new week before you apply it, including any day you would miss.

A change can cover this day only, the rest of the week, or every week from now on. Your saved plan stays as it was, so you can always go back to it. Sets you already logged are kept.

## Data sources

- Dining menus, hours, and prices are public information from UW Housing and Food Services, collected by a Python scraper.
- The exercise library is collected by a second Python scraper.
- Nutrition data comes from [USDA FoodData Central](https://fdc.nal.usda.gov/), the [Canadian Nutrient File](https://food-nutrition.canada.ca/cnf-fce/), and [Open Food Facts](https://world.openfoodfacts.org/). Only USDA needs a key.
- Pantry recipes come from [TheMealDB](https://www.themealdb.com/).

## Author

I'm Mrithunjay Tanish Shanmuganand, a University of Washington student. I design, build, and maintain UW Fuel on my own. More at https://github.com/mrithunjay26.

## License and disclaimer

Released under the MIT License.

UW Fuel is an independent student project. It is not affiliated with, endorsed by, or sponsored by the University of Washington or UW Housing and Food Services. Dining data may be out of date or wrong, so check with the dining location. Calorie targets, macros, scan results, and AI suggestions are for information only and do not replace medical, nutrition, or fitness advice from a professional.

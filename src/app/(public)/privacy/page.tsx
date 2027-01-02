import type { Metadata } from "next";
import Link from "next/link";
import { DocSection, Callout } from "@/components/docs/DocKit";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How UW Fuel handles your data.",
};

const UPDATED = "January 2, 2027";

export default function PrivacyPage() {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-[30px] font-extrabold leading-tight text-ink md:text-[40px]">
          Privacy Policy
        </h1>
        <p className="mt-2 text-[13px] text-ink-faint">Last updated {UPDATED}</p>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">
          UW Fuel is built privacy first: you bring your own AI key and can bring your own database. This policy
          explains what’s collected, where it’s stored, and who can see it.
        </p>
      </div>

      <Callout type="security" title="The short version">
        We don’t sell your data. Your Cohere key and database settings are encrypted and stored under your account.
        Your meal and workout data lives in your own Firebase project if you connect one, otherwise in the shared
        project, isolated to your account. Meal photos go through our server to an AI provider to be read, and we
        don’t save them.
      </Callout>

      <DocSection title="1. Information we handle">
        <ul className="ml-4 flex list-disc flex-col gap-1.5">
          <li><b className="font-semibold text-ink">Account info:</b> the email/display name from Firebase Authentication when you sign up or sign in with Google.</li>
          <li><b className="font-semibold text-ink">Profile &amp; activity:</b> weight, goals, logged meals, workouts, plans, food spending, pantry items, class schedule and saved places, and chat history you create.</li>
          <li><b className="font-semibold text-ink">Food needs:</b> the diets, allergens, and foods to avoid that you choose to enter.</li>
          <li><b className="font-semibold text-ink">Photos and food descriptions:</b> the pictures, notes, text, and barcodes you submit when you scan a meal or your pantry.</li>
          <li><b className="font-semibold text-ink">Credentials:</b> your Cohere API key and (optional) personal Firebase configuration.</li>
          <li><b className="font-semibold text-ink">Location (only if you enable it):</b> used to find nearby dining and walking directions.</li>
        </ul>
      </DocSection>

      <DocSection title="2. Where your data is stored">
        <p>
          If you connect your own Firebase Realtime Database, your profile and activity are stored
          <b className="font-semibold text-ink"> in your project</b>. Otherwise they’re stored in UW Fuel’s shared
          Firebase project under <span className="font-mono text-[13px]">users/&#123;your-id&#125;</span>, isolated to
          your account by security rules. Either way, your Cohere key and database settings are stored under your
          UW Fuel account. Our server encrypts them before they are saved and decrypts them when you sign in.
        </p>
        <p>
          To load quickly and work offline, the app also keeps a copy of your data and any unsent changes{" "}
          <b className="font-semibold text-ink">in your browser’s storage</b> on each device you use. Your Cohere key is not part of that copy. Signing
          out does not erase it, so clear the site’s data in your browser if you share the device.
        </p>
      </DocSection>

      <DocSection title="3. AI features and your Cohere key">
        <p>
          <b className="font-semibold text-ink">Chat, meal plans, workouts, and goal tips</b> are sent from your device straight to Cohere with your key.
          A request can include your first name, weight and goals, recent nutrition or workout totals, food needs you
          type in, your messages, and the dining menu, depending on the feature.
        </p>
        <p>
          <b className="font-semibold text-ink">Meal and pantry scans</b> work differently. Your photos or description, any note you add, the food list you ask it to correct, and your Cohere
          key go to UW Fuel’s server, which passes them to Cohere. If you have no key, or Cohere can’t answer, the
          server may send all of that except your key to a backup provider, Google Gemini or Anthropic, using UW Fuel’s
          own key. Your Cohere key is never sent to a backup provider.
        </p>
        <p>
          We don’t save scan photos on our server or in the database. The foods, amounts, and nutrition you choose to
          log are saved like any other meal. Each AI provider handles what it receives under its own privacy policy, so
          avoid including people or personal documents in a photo.
        </p>
      </DocSection>

      <DocSection title="4. Location data">
        <p>
          Geolocation is requested only when you turn on a nearby feature or live directions, and your live location is
          {" "}<b className="font-semibold text-ink">not saved to your account</b>. You can deny or revoke location permission at any time in your browser.
        </p>
        <p>
          To draw a walking route, My Day sends the start and end points to OpenStreetMap’s public routing service (routing.openstreetmap.de). The start
          is your current location when live directions are on, or the previous stop in your day when they are off.
          Recent routes are kept in your browser’s storage.
        </p>
      </DocSection>

      <DocSection title="5. Dining and nutrition data">
        <p>
          UW dining menus, hours, and pricing are public information scraped from University of Washington Housing
          &amp; Food Services and stored in the shared project for everyone to read. This data contains no personal
          information about you.
        </p>
        <p>
          To check calories, our server looks up food names in USDA FoodData Central, the Canadian Nutrient File, and
          Open Food Facts, and looks up barcodes in Open Food Facts. Recipe ideas come from TheMealDB, which receives
          ingredient names from your pantry. These services get the search text or barcode from our server. They don’t
          get your photos, name, or account. Product and recipe pictures load directly from Open Food Facts and TheMealDB,
          so those sites see your IP address, as with any website.
        </p>
      </DocSection>

      <DocSection title="6. Third party services">
        <ul className="ml-4 flex list-disc flex-col gap-1.5">
          <li><b className="font-semibold text-ink">Cohere</b>: answers AI requests and reads scans using your key.</li>
          <li><b className="font-semibold text-ink">Google Gemini or Anthropic</b>: may read scans as a backup.</li>
          <li><b className="font-semibold text-ink">Google Firebase</b>: authentication and database.</li>
          <li><b className="font-semibold text-ink">Vercel</b>: hosts the app and the server that handles scans and encryption.</li>
          <li><b className="font-semibold text-ink">USDA, Health Canada, Open Food Facts, and TheMealDB</b>: food, barcode, and recipe lookups.</li>
          <li><b className="font-semibold text-ink">OpenStreetMap</b>: map tiles and walking routes. <b className="font-semibold text-ink">CARTO</b>: map tiles if you pick another map style.</li>
          <li><b className="font-semibold text-ink">unpkg</b>: serves the files that display maps. <b className="font-semibold text-ink">Google Maps</b>: opens for directions when you tap the link.</li>
        </ul>
      </DocSection>

      <DocSection title="7. Your choices and data deletion">
        <p>
          You can remove your Cohere key or disconnect your personal database any time in <b className="font-semibold text-ink">Profile</b>.
          You can delete logged meals, workouts, chat conversations, and your class schedule in the app. To delete your account data
          entirely, remove it from your connected database, or contact us to remove your account node from the shared
          project.
        </p>
      </DocSection>

      <DocSection title="8. Security">
        <p>
          Your Cohere key and database settings are encrypted with AES-256-GCM before they are stored, and they are kept
          out of browser storage. No system is perfectly secure; keep your account credentials and
          any personal database URL private.
        </p>
      </DocSection>

      <DocSection title="9. Children’s privacy">
        <p>UW Fuel is intended for university students and is not directed to children under 13.</p>
      </DocSection>

      <DocSection title="10. Changes &amp; contact">
        <p>
          We may update this policy; material changes will be reflected by the “last updated” date. Questions? See the
          project repository linked in the app, or review our{" "}
          <Link href="/terms" className="font-semibold text-accent-ink underline">Terms of Service</Link>.
        </p>
      </DocSection>
    </div>
  );
}

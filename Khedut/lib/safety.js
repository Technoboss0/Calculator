// Checks that run on every AI answer before a farmer sees it.
import { readFileSync } from "node:fs";

const list = JSON.parse(readFileSync(new URL("../data/pesticides.json", import.meta.url), "utf8"));

const normalise = (s) =>
  ` ${s.toLowerCase().replace(/sulph/g, "sulf").replace(/[^a-z0-9]+/g, " ").trim()} `;
const mentions = (text, name) => normalise(text).includes(normalise(name));

const neverSuggest = [...list.banned, ...list.restrictedNeverSuggest];

export function isBlocked(medicineName, cropEnglish) {
  if (neverSuggest.some((name) => mentions(medicineName, name))) return true;
  return Object.entries(list.bannedOnCrop).some(
    ([name, crops]) =>
      mentions(medicineName, name) &&
      // Crop unknown: we cannot rule out a banned use, so block it.
      (!cropEnglish.trim() || mentions(cropEnglish, "unknown") || crops.some((c) => mentions(cropEnglish, c))),
  );
}

export function applySafety(d) {
  // Without a clear diagnosis, spraying a chemical is a guess.
  const sure = d.status === "diagnosed" && d.confidence !== "low";
  const allowed = d.medicines.filter((m) => !isBlocked(m.name_english, d.crop_english));
  return {
    ...d,
    medicines: sure ? allowed : [],
    do_now: d.do_now.filter((step) => !neverSuggest.some((name) => mentions(step, name))),
    medicines_removed: d.medicines.length - allowed.length,
    medicines_withheld: !sure,
  };
}

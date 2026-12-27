// Compares two AI answers about the same photo. Anything short of a clear match counts as
// "not certain", because a wrong medicine is worse than no medicine.
const SAME_CROP = [
  ["maize", "corn"], ["rice", "paddy"], ["eggplant", "brinjal", "aubergine"], ["okra", "bhindi", "ladyfinger"],
  ["chilli", "chili", "chile", "pepper", "capsicum"], ["groundnut", "peanut"], ["chickpea", "gram"],
  ["pigeonpea", "arhar", "tur"], ["sorghum", "jowar"], ["cassava", "tapioca"],
];
const FILLER = new Set(["disease", "infestation", "infection", "attack", "damage", "pest", "common", "of", "on", "the", "leaf"]);

const words = (s) => s.toLowerCase().replace(/\(.*?\)/g, " ").match(/[a-z]+/g) ?? [];
const singular = (w) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w);

function cropKey(crop) {
  const w = words(crop).map(singular);
  const group = SAME_CROP.find((names) => names.some((n) => w.includes(n)));
  return group ? group[0] : w.join(" ");
}

export const sameCrop = (a, b) => cropKey(a.crop_english) !== "" && cropKey(a.crop_english) === cropKey(b.crop_english);

export function sameProblem(a, b) {
  const [ga, sa] = words(a.scientific_name);
  const [gb, sb] = words(b.scientific_name);
  if (ga && gb) {
    const wholeGenus = (s) => !s || s === "sp" || s === "spp" || s === "species";
    return ga === gb && (sa === sb || wholeGenus(sa) || wholeGenus(sb));
  }
  const crops = new Set(SAME_CROP.flat().concat(words(a.crop_english), words(b.crop_english)).map(singular));
  const key = (d) => words(d.problem_english).map(singular).filter((w) => !FILLER.has(w) && !crops.has(w)).sort().join(" ");
  return key(a) !== "" && key(a) === key(b);
}

const LEVELS = ["low", "medium", "high"];
const unique = (list) => [...new Set(list.map((s) => s.trim()).filter(Boolean))];

// `a` is the stronger model's answer. `b` is undefined when only one model answered.
export function combine(a, b) {
  if (!b) {
    if (a.status === "not_a_crop") return { ...a, check: "single" };
    return notCertain(a, [a], "single", a.do_now);
  }
  if (a.status === b.status && (a.status === "healthy" || a.status === "not_a_crop")) return { ...a, check: "agreed" };

  const confidence = LEVELS[Math.min(LEVELS.indexOf(a.confidence), LEVELS.indexOf(b.confidence))];
  const clear = a.status === "diagnosed" && b.status === "diagnosed" && confidence !== "low";
  if (clear && sameCrop(a, b) && sameProblem(a, b))
    // If either model says no medicine helps, do not suggest one.
    return { ...a, confidence, medicines: b.medicines.length ? a.medicines : [], check: "agreed" };

  return notCertain(a, [a, b], "disagreed", []);
}

function notCertain(a, answers, check, do_now) {
  const named = answers.filter((d) => d.status === "diagnosed" || d.status === "uncertain");
  const agreeOnCrop = answers.length === 1 || sameCrop(...answers);
  return {
    ...a,
    check,
    do_now,
    status: "uncertain",
    confidence: "low",
    severity: "unknown",
    crop: agreeOnCrop ? a.crop : "",
    problem: "",
    problem_english: "",
    explanation: "",
    medicines: [],
    other_possibilities: unique([...named.map((d) => d.problem), ...named.flatMap((d) => d.other_possibilities)]).slice(0, 5),
    question: answers.map((d) => d.question).find(Boolean) ?? "",
    // The reasons were written for a diagnosis we no longer trust. Expert help comes first.
    schemes: [{ id: "npss", reason: "" }, ...a.schemes.filter((s) => s.id !== "npss").map((s) => ({ ...s, reason: "" }))].slice(0, 3),
  };
}

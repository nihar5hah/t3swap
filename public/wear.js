// Runs before the first paint, on every page: puts the theme you tried on back on. The site's twelve colors, in the order
// wear() in look.mjs lists them.
const WEAR = ["--ground", "--rail", "--surface", "--raised", "--line", "--ink", "--soft", "--accent", "--on-accent", "--accent-ink", "--code", "--code-ink"];
function dressUp(worn) {
  const { style } = document.documentElement;
  WEAR.forEach((name, i) => (worn ? style.setProperty(name, worn.c[i]) : style.removeProperty(name)));
  style.colorScheme = worn ? worn.m : "";
}
let worn = null;
try {
  worn = JSON.parse(localStorage.getItem("t3swap-wear"));
  if (worn) dressUp(worn);
} catch {
  worn = null;
}

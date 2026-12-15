// Contrôle axe-core en thème clair et sombre, 375 et 1440 px, menus ouverts.
// Usage : node scripts/axe-theme.mjs http://localhost:4252
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const base = process.argv[2] ?? "http://localhost:4252";
const PAGES = ["/", "/outils", "/outils/generateur-bandeau", "/auto-evaluation", "/fonctionnalites", "/surveillance", "/regles", "/tarifs", "/contact", "/mentions-legales", "/confidentialite", "/cgv", "/a-propos", "/accessibilite"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : "chrome" });
let total = 0;
for (const theme of ["light", "dark"]) {
  for (const width of [375, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", locale: "fr-FR" });
    await ctx.addInitScript((t) => { try { localStorage.setItem("konsent-theme", t); localStorage.setItem("theme", t); } catch {} }, theme);
    const page = await ctx.newPage();
    for (const path of PAGES) {
      await page.goto(base + path, { waitUntil: "load", timeout: 120000 });
      await page.waitForTimeout(1200);
      const v = (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations;
      total += v.length;
      for (const x of v) console.log(`${theme} ${width} ${path} [${x.impact}] ${x.id} x${x.nodes.length} ${x.nodes.slice(0, 3).map((n) => n.target.join(" ") + " :: " + (n.any[0]?.message ?? "").slice(0, 110)).join(" | ")}`);
    }
    await ctx.close();
  }
}
console.log("TOTAL violations:", total);
await browser.close();

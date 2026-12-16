import { expect, test, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

test.beforeEach(async ({ page }) => {
  await page.goto("/dev.html");
  await page.evaluate(() => window.localStorage.clear());
});

test("player can choose a starter and move on the tile map", async ({ page }) => {
  await page.goto("/dev.html");

  await expect(page.getByRole("heading", { name: "Briarbrook League" })).toBeVisible();
  await page.getByRole("button", { name: /Cindillo/ }).click();
  await expect(page.getByTestId("status")).toContainText("Starter: Cindillo");

  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("status")).toContainText("Tile 3,7");

  await page.keyboard.press("Space");
  await expect(page.getByTestId("dialogue")).toContainText("Nothing responds.");
});

test("mobile controls expose movement and confirm actions", async ({ page }) => {
  await page.goto("/dev.html");

  await page.getByRole("button", { name: "Right", exact: true }).click();
  await expect(page.getByTestId("status")).toContainText("Tile 3,7");

  await page.getByRole("button", { name: "Muted" }).click();
  await expect(page.getByRole("button", { name: "Sound On" })).toBeVisible();

  await page.getByRole("button", { name: "A", exact: true }).click();
  await expect(page.getByTestId("dialogue")).toContainText("Nothing responds.");
});

test("visible reset clears autosaved progress", async ({ page }) => {
  await page.goto("/dev.html");
  await page.getByRole("button", { name: /Cindillo/ }).click();
  await expect(page.getByTestId("status")).toContainText("Starter: Cindillo");

  await page.getByRole("button", { name: "Reset" }).click();

  await expect(page.getByTestId("status")).toContainText("Starter: none");
  await page.reload();
  await expect(page.getByTestId("status")).toContainText("Starter: none");
});

test("test hooks are available only behind query flag", async ({ page }) => {
  await page.goto("/dev.html");
  await expect.poll(async () => page.evaluate(() => Boolean(window.__briarbrookTestHooks))).toBe(false);

  await page.goto("/dev.html?test=1");
  await page.getByRole("button", { name: /Sprigget/ }).click();
  await page.evaluate(() => {
    window.__briarbrookTestHooks?.grantCharms(9);
    window.__briarbrookTestHooks?.jumpTo(11, 2);
    window.__briarbrookTestHooks?.forceEncounter();
  });

  await expect(page.getByTestId("status")).toContainText("Capture Charms: 9");
  await expect(page.getByTestId("battle")).toContainText("Wild");
});

test("cancel controls back out of wild encounters", async ({ page }) => {
  await page.goto("/dev.html?test=1");
  await page.getByRole("button", { name: /Sprigget/ }).click();
  await page.evaluate(() => window.__briarbrookTestHooks?.forceEncounter());
  await expect(page.getByTestId("battle")).toContainText("Wild");

  await page.keyboard.press("Escape");

  await expect(page.getByTestId("battle")).toBeEmpty();
  await expect(page.getByTestId("dialogue")).toContainText("backed away");
});

test("tall grass can start and resolve a wild battle", async ({ page }) => {
  await page.goto("/dev.html?seed=1");

  await page.getByRole("button", { name: /Cindillo/ }).click();
  for (const key of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowRight", "ArrowRight", "ArrowRight"]) {
    await page.keyboard.press(key);
  }

  await expect(page.getByTestId("battle")).toContainText("Battle Scene");
  await page.getByRole("button", { name: "Cinder Roll" }).click();
  await expect(page.getByTestId("dialogue")).toContainText(/fainted|used/);
});

async function meetFlarabbit(page: Page, seed: number) {
  await page.goto(`/dev.html?seed=${seed}`);
  await page.getByRole("button", { name: /Cindillo/ }).click();
  for (const [key, steps] of [["ArrowRight", 6], ["ArrowUp", 5], ["ArrowRight", 3]] as const) {
    for (let i = 0; i < steps; i += 1) await page.keyboard.press(key);
  }
  await expect(page.getByTestId("battle")).toContainText("Flarabbit");
}

test("player can capture Flarabbit and restore it from autosave", async ({ page }) => {
  await meetFlarabbit(page, 2);
  await page.getByRole("button", { name: "Capture Charm" }).click();
  const guide = page.getByTestId("field-guide");
  await expect(guide.getByText("Flarabbit: captured", { exact: true })).toBeVisible();
  await expect(guide).toContainText("Party: Cindillo, Flarabbit");
  await expect(page.getByTestId("battle")).toBeEmpty();
  await page.reload();
  await expect(guide.getByText("Flarabbit: captured", { exact: true })).toBeVisible();
  await expect(guide).toContainText("Party: Cindillo, Flarabbit");
  await expect(page.getByTestId("status")).toContainText("Capture Charms: 4");
});

test("a missed charm spends one without capturing or ending the encounter", async ({ page }) => {
  await meetFlarabbit(page, 1);
  await page.getByRole("button", { name: "Capture Charm" }).click();
  await expect(page.getByTestId("dialogue")).toContainText("Capture failed.");
  await expect(page.getByTestId("field-guide").getByText("Flarabbit: seen", { exact: true })).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("Capture Charms: 4");
  await expect(page.getByTestId("battle")).toContainText("Flarabbit");
});

test("a missed charm with the last creature at one HP returns the party to the Healing Hut", async ({ page }) => {
  await page.goto("/dev.html?seed=1");
  await page.getByRole("button", { name: /Cindillo/ }).click();
  await page.evaluate(() => {
    const key = "briarbrook-league-v1";
    const raw = window.localStorage.getItem(key);
    if (!raw) throw Error("Expected the chosen starter to be saved");
    const save = JSON.parse(raw) as { position: { x: number; y: number }; party: Array<{ hp: number }>; facing: string };
    save.position = { x: 10, y: 2 };
    save.facing = "east";
    save.party[0]!.hp = 1;
    window.localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  const status = page.getByTestId("status");
  await expect(status).toContainText("Cindillo HP 1.");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("battle")).toContainText("Flarabbit");
  await page.getByRole("button", { name: "Capture Charm" }).click();
  await expect(page.getByTestId("dialogue")).toContainText("blacked out and returned to the Healing Hut");
  await expect(status).toContainText("Tile 3,7 facing north");
  await expect(status).toContainText("Cindillo HP 33.");
  await expect(status).toContainText("Capture Charms: 3");
  await expect(page.getByTestId("battle")).toBeEmpty();
});

test("player can earn the Meadow Badge and see the win panel", async ({ page }) => {
  await page.goto("/dev.html?seed=999");

  await page.getByRole("button", { name: /Cindillo/ }).click();
  for (const key of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "Space"]) {
    await page.keyboard.press(key);
  }

  await expect(page.getByTestId("battle")).toContainText("Badge Meadow");
  for (let i = 0; i < 4; i += 1) {
    await page.getByRole("button", { name: "Cinder Roll" }).click();
  }

  await expect(page.getByTestId("status")).toContainText("Meadow Badge: earned");
  await expect(page.getByTestId("win-panel")).toContainText("Briarbrook League begins");
});

test("root index works through direct file packaging", async ({ page }) => {
  await page.goto(pathToFileURL(`${process.cwd()}/index.html`).href);
  await page.evaluate(() => window.localStorage.clear());

  await expect(page.getByRole("heading", { name: "Briarbrook League" })).toBeVisible();
  await page.getByRole("button", { name: /Sprigget/ }).click();
  await expect(page.getByTestId("status")).toContainText("Starter: Sprigget");
});

test("a damaged autosave can be replaced with a playable save", async ({ page }) => {
  await page.goto("/dev.html");
  await page.evaluate(() => {
    window.localStorage.setItem("briarbrook-league-v1", "{damaged");
  });

  await page.reload();
  await expect(page.getByTestId("status")).toContainText("Starter: none");
  await page.getByRole("button", { name: /Sprigget/ }).click();
  await expect(page.getByTestId("status")).toContainText("Starter: Sprigget");

  await page.reload();
  await expect(page.getByTestId("status")).toContainText("Starter: Sprigget");
});

if (process.env.BRIARBROOK_COVERAGE_DIR) {
  type Counters = Record<string, unknown>;
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.addEventListener("pagehide", () => {
        const coverage = (globalThis as typeof globalThis & { __coverage__?: Counters }).__coverage__;
        if (!coverage) return;
        const previous = JSON.parse(sessionStorage.getItem("briarbrook-coverage") || "[]") as Counters[];
        sessionStorage.setItem("briarbrook-coverage", JSON.stringify([...previous, coverage]));
      });
    });
  });
  test.afterEach(async ({ page }) => {
    const snapshots = await page.evaluate(() => {
      const previous = JSON.parse(sessionStorage.getItem("briarbrook-coverage") || "[]") as Counters[];
      const coverage = (globalThis as typeof globalThis & { __coverage__?: Counters }).__coverage__;
      return coverage ? [...previous, coverage] : previous;
    });
    writeFileSync(join(process.env.BRIARBROOK_COVERAGE_DIR!, randomUUID() + ".json"), JSON.stringify(snapshots));
  });
}

test("battle controls preserve the encounter until the visible cancel button is used", async ({ page }) => {
  await page.goto("/dev.html?test=1");
  await page.getByRole("button", { name:/Cindillo/ }).click();
  await page.getByRole("button", { name:"Muted" }).click();
  await page.getByRole("button", { name:"Sound On" }).click();
  await expect(page.getByRole("button", { name:"Muted" })).toBeVisible();
  await page.evaluate(() => window.__briarbrookTestHooks?.forceEncounter());
  await page.getByRole("button", { name:"Right", exact:true }).click();
  await expect(page.getByTestId("battle")).toContainText("Battle Scene");
  await page.getByRole("button", { name:"B", exact:true }).click();
  await expect(page.getByTestId("battle")).toBeEmpty();
  await expect(page.getByTestId("dialogue")).toContainText("backed away");
  await page.getByTestId("starter-grid").dispatchEvent("click");
  await expect(page.getByTestId("status")).toContainText("Starter: Cindillo");
});

test("the controls remain usable when the canvas cannot provide a drawing context", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto("/dev.html");
  await expect(page.getByRole("heading", { name:"Briarbrook League" })).toBeVisible();
  await page.getByRole("button", { name:/Sprigget/ }).click();
  await page.getByRole("button", { name:"Right", exact:true }).click();
  await expect(page.getByTestId("status")).toContainText("Tile 3,7");
});

test("a save with a retired creature name still displays its party and guide", async ({ page }) => {
  await page.goto("/dev.html");
  await page.getByRole("button", { name:/Cindillo/ }).click();
  await page.evaluate(() => {
    const key="briarbrook-league-v1";
    const saved=JSON.parse(localStorage.getItem(key)!);
    saved.party[0].speciesId="retired-species";
    saved.guide["retired-species"]="seen";
    localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.getByTestId("status")).toContainText("retired-species HP");
  await expect(page.getByTestId("field-guide")).toContainText("retired-species: seen");
});

for (const [missing, diagnostic] of [
  ["root", "Missing app root."],
  ["status", "Briarbrook UI failed to mount."],
] as const) {
  test(`startup names the missing ${missing} element`, async ({ page }) => {
    await page.addInitScript((target) => {
      if (target === "root") {
        const lookup = Document.prototype.querySelector;
        Document.prototype.querySelector = function (selector: string) {
          return selector === "#app" ? null : lookup.call(this, selector);
        };
      } else {
        const lookup = Element.prototype.querySelector;
        Element.prototype.querySelector = function (selector: string) {
          return selector === "[data-testid='status']" ? null : lookup.call(this, selector);
        };
      }
    }, missing);
    const [error] = await Promise.all([page.waitForEvent("pageerror"), page.goto("/dev.html")]);
    expect(error.message).toBe(diagnostic);
  });
}

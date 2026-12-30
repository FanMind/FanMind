import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

/** Declarations that win for one class at one viewport width, later rules last. */
function cascade(css, className, width) {
  const source = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  const styles = {};
  const apply = (text) => {
    for (const [, selectors, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
      if (!selectors.split(",").some((selector) => selector.trim() === className)) continue;
      for (const declaration of body.split(";")) {
        const [name, value] = declaration.split(/:(.*)/su);
        if (value) styles[name.trim()] = value.trim();
      }
    }
  };
  let rest = source;
  for (;;) {
    const start = rest.indexOf("@media");
    if (start === -1) break;
    apply(rest.slice(0, start));
    const open = rest.indexOf("{", start);
    let depth = 1;
    let end = open + 1;
    while (depth) {
      if (rest[end] === "{") depth += 1;
      if (rest[end] === "}") depth -= 1;
      end += 1;
    }
    const query = rest.slice(start, open);
    const max = query.match(/max-width:\s*(\d+)px/u);
    const min = query.match(/min-width:\s*(\d+)px/u);
    const matches =
      (max || min) && (!max || width <= Number(max[1])) && (!min || width >= Number(min[1]));
    if (matches) apply(rest.slice(open + 1, end - 1));
    rest = rest.slice(end);
  }
  apply(rest);
  return styles;
}

test("the stacked workspace header never wraps its actions into a second column", async () => {
  const css = await read("src/app/dashboard/dashboard.module.css");
  for (const width of [320, 360, 390, 768, 860]) {
    const topbar = cascade(css, ".topbar", width);
    assert.equal(topbar["flex-direction"], "column", String(width));
    assert.equal(topbar["flex-wrap"], "nowrap", String(width));
    assert.equal(cascade(css, ".topbarActions", width)["flex-wrap"], "wrap", String(width));
  }
  // Above the stacked layout nothing changes.
  for (const width of [861, 960, 1024]) {
    assert.equal(cascade(css, ".topbar", width)["flex-wrap"], "wrap", String(width));
  }
  assert.equal(cascade(css, ".topbar", 1440)["flex-wrap"], undefined);
});

test("the admin notification menu spans the header on narrow screens only", async () => {
  const css = await read("src/app/admin/billing/adminBilling.module.css");
  for (const width of [360, 390, 960]) {
    assert.equal(cascade(css, ".notificationBell", width).position, "static", String(width));
    assert.equal(cascade(css, ".notificationMenu", width).left, "0", String(width));
    assert.equal(cascade(css, ".notificationMenu", width)["overflow-y"], "auto", String(width));
  }
  // Between the stacked and the wide header the menu keeps its width, but starts
  // at the left edge of the header instead of leaving the screen.
  for (const width of [961, 1024, 1180]) {
    assert.equal(cascade(css, ".notificationBell", width).position, "static", String(width));
    assert.equal(cascade(css, ".notificationMenu", width).left, "0", String(width));
    assert.equal(cascade(css, ".notificationMenu", width).right, "auto", String(width));
    assert.match(cascade(css, ".notificationMenu", width).width, /380px/u, String(width));
  }
  assert.equal(cascade(css, ".notificationBell", 1181).position, "relative");
  assert.equal(cascade(css, ".notificationMenu", 1181).left, undefined);
});

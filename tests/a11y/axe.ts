import axe from "axe-core";

/**
 * Runs axe-core over a rendered element and returns one line per failing
 * node, so a test failure names the rule and the element. Colour contrast
 * is off because jsdom does no layout and cannot measure it;
 * tests/a11y/contrast.test.ts checks the colours instead.
 */
export async function axeViolations(element: Element): Promise<string[]> {
  const result = await axe.run(element, {
    rules: { "color-contrast": { enabled: false } },
    resultTypes: ["violations"],
  });
  return result.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(" ")}: ${v.help}`),
  );
}

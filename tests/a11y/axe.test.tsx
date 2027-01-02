import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { axeViolations } from "./axe";

describe("the accessibility check itself", () => {
  it("reports a violation it should, so a passing page test means something", async () => {
    const { container } = render(
      <main>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src="x.png" />
        <button type="button" />
      </main>,
    );
    const found = await axeViolations(container);
    expect(found.some((v) => v.startsWith("image-alt"))).toBe(true);
    expect(found.some((v) => v.startsWith("button-name"))).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { memberTag, personLabel } from "@/lib/triage-people";

describe("memberTag", () => {
  it("is four characters from an alphabet with no look-alike letters, and the same every time", () => {
    const tag = memberTag("user_2abcDEF123");
    expect(tag).toMatch(/^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}$/);
    expect(memberTag("user_2abcDEF123")).toBe(tag);
  });

  it("tells different members apart", () => {
    const tags = new Set(Array.from({ length: 200 }, (_, i) => memberTag(`user_${i}`)));
    expect(tags.size).toBeGreaterThan(195);
  });
});

describe("personLabel", () => {
  it("reads the signed-in user as you", () => {
    expect(personLabel("user_1", "user_1")).toBe("you");
    expect(personLabel("user_1", "user_1", { capital: true })).toBe("You");
  });

  it("reads another member as member and a tag, never the id", () => {
    const label = personLabel("user_2", "user_1");
    expect(label).toBe(`member ${memberTag("user_2")}`);
    expect(label).not.toContain("user_2");
    expect(personLabel("user_2", "user_1", { capital: true })).toBe(`Member ${memberTag("user_2")}`);
  });

  it("reads nobody as you when the signed-in user is not known", () => {
    expect(personLabel("user_1", null)).toBe(`member ${memberTag("user_1")}`);
  });

  it("reads a database role's write as database maintenance, without the role name", () => {
    expect(personLabel("db:knot_shore_owner", "user_1")).toBe("database maintenance");
  });

  it("has a neutral label when there is no id", () => {
    expect(personLabel(null, "user_1")).toBe("an unknown member");
    expect(personLabel("", "user_1", { capital: true })).toBe("An unknown member");
  });
});

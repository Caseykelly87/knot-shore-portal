import { describe, it, expect, vi, beforeEach } from "vitest";

// notFound() throws in Next; model that so a page that calls it stops.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const { fetchStoreData, fetchDepartmentData } = vi.hoisted(() => ({
  fetchStoreData: vi.fn(),
  fetchDepartmentData: vi.fn(),
}));
vi.mock("@/lib/store-data", () => ({ fetchStoreData }));
vi.mock("@/lib/department-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/department-data")>()),
  fetchDepartmentData,
}));

import StorePage from "@/app/stores/[id]/page";
import DepartmentPage from "@/app/departments/[id]/page";

beforeEach(() => {
  fetchStoreData.mockReset();
  fetchDepartmentData.mockReset();
});

describe("store route id", () => {
  it.each(["1abc", "abc", "1e3", "1.5", "-1", "0", ""])(
    "answers /stores/%j with a 404 without looking anything up",
    async (id) => {
      await expect(StorePage({ params: Promise.resolve({ id }) })).rejects.toThrow("NEXT_NOT_FOUND");
      expect(fetchStoreData).not.toHaveBeenCalled();
    },
  );

  it("looks up a plain numeric id as that store", async () => {
    fetchStoreData.mockRejectedValue(new Error("stop after lookup"));
    await expect(StorePage({ params: Promise.resolve({ id: "7" }) })).rejects.toThrow("stop after lookup");
    expect(fetchStoreData).toHaveBeenCalledWith(7);
  });
});

describe("department route id", () => {
  it.each(["3abc", "abc", "1e1", "2.5", "-3", "0", "11", ""])(
    "answers /departments/%j with a 404 without looking anything up",
    async (id) => {
      await expect(DepartmentPage({ params: Promise.resolve({ id }) })).rejects.toThrow("NEXT_NOT_FOUND");
      expect(fetchDepartmentData).not.toHaveBeenCalled();
    },
  );

  it("looks up a plain numeric id as that department", async () => {
    fetchDepartmentData.mockRejectedValue(new Error("stop after lookup"));
    await expect(DepartmentPage({ params: Promise.resolve({ id: "3" }) })).rejects.toThrow("stop after lookup");
    expect(fetchDepartmentData).toHaveBeenCalledWith(3);
  });
});

import { describe, expect, it } from "vitest";
import { bmi, epley, variation, volume } from "@/features/gymtrack/metrics";

describe("GymTrack metrics", () => {
  it("calculates training volume using only completed effective load sets", () => {
    expect(
      volume([
        { weight_kg: 50, reps: 10, completed: true, warmup: false },
        { weight_kg: 20, reps: 10, completed: true, warmup: true },
        { weight_kg: 60, reps: 8, completed: false, warmup: false },
      ]),
    ).toBe(500);
    expect(
      volume(
        [{ weight_kg: 50, reps: 10, completed: true, warmup: false }],
        "duration",
      ),
    ).toBe(0);
  });

  it("uses Epley only for appropriate sets", () => {
    expect(epley(100, 10)).toBeCloseTo(133.333, 3);
    expect(epley(100, 11)).toBeNull();
    expect(epley(0, 5)).toBeNull();
  });

  it("does not divide by zero in percentage variations", () => {
    expect(variation(10, 0)).toBeNull();
    expect(variation(110, 100)).toBeCloseTo(10);
  });

  it("calculates BMI from centimeters and rejects missing values", () => {
    expect(bmi(80, 180)).toBeCloseTo(24.69, 2);
    expect(bmi(null, 180)).toBeNull();
  });
});

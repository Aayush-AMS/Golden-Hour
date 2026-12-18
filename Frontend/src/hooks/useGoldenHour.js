import { useContext } from "react";
import { GoldenHourContext } from "../context/contextDef";

export function useGoldenHour() {
  const ctx = useContext(GoldenHourContext);
  if (!ctx) {
    throw new Error("useGoldenHour must be used within GoldenHourProvider");
  }
  return ctx;
}

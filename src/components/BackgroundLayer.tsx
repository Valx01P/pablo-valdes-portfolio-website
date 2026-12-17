"use client";
import { useTheme } from "@/app/lib/store";
import CasinoBackground from "./CasinoBackground";

// Bridges the global theme store to the fixed casino backdrop so it can live in
// the server-rendered root layout.
const BackgroundLayer = () => {
  const { darkMode, swagMode } = useTheme();
  return <CasinoBackground darkMode={darkMode} swagMode={swagMode} />;
};

export default BackgroundLayer;

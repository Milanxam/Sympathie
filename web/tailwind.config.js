import { toTailwindColors } from "./src/theme.js";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // All colors come from src/theme.js — edit that file to retheme the app.
      colors: toTailwindColors(),
      screens: {
        // Short viewports (small phones, landscape): compact layouts.
        short: { raw: "(max-height: 700px)" },
        tiny: { raw: "(max-height: 560px)" },
        // Landscape phones / low-height windows: switch to side-by-side.
        land: { raw: "(orientation: landscape) and (max-height: 600px)" },
      },
    },
  },
  plugins: [],
};

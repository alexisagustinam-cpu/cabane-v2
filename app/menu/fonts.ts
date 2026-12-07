import { Gloock, Barlow_Semi_Condensed } from "next/font/google";

export const display = Gloock({ subsets: ["latin"], weight: "400", variable: "--f-display", display: "swap" });
export const text = Barlow_Semi_Condensed({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--f-text", display: "swap" });

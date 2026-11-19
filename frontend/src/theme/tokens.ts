/**
 * IntelEra Admin Portal Design Tokens
 * Oat Milk + Charcoal + IntelEra Red
 * 
 * 60% Oat Milk: #F3EFE8
 * 30% Charcoal: #292929
 * 10% IntelEra Red: #B5090B
 */
export const INTELERA_THEME = {
  colors: {
    // 10% Brand Accent
    brandRed: "#B5090B",
    brandRedHover: "#960709",
    brandRedTint: "#FBF2F2",

    // 60% Canvas & Surfaces
    oatMilk: "#F3EFE8",
    surfaceWhite: "#FFFFFF",

    // 30% Structure & Charcoal Typography
    charcoal: "#292929",
    textPrimary: "#292929",
    textSecondary: "#77716A",

    // Warm Dividers & Borders
    warmBorder: "#E7E2DA",

    // Semantic Statuses
    semantic: {
      success: "#16845B",
      warning: "#D99127",
      error: "#B5090B",
      info: "#3567A8",
    },
  },
} as const;

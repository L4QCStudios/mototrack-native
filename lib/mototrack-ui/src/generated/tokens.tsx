/* GENERATED FROM tokens.json -- DO NOT EDIT. Run scripts/build-tokens.mjs. */
// Portable design tokens (colors as hex). Web consumes the theme via
// src/index.css; mobile (Expo) and any other platform import this object so the
// whole product shares one source of truth.
export const tokens = {
  "color": {
    "light": {
      "primary": "#FF5A1F",
      "secondary": "#343A44",
      "accent": "#2BD9C4",
      "background": "#F4F2EE",
      "foreground": "#14161A",
      "card": "#F4F2EE",
      "cardForeground": "#14161A",
      "popover": "#F4F2EE",
      "popoverForeground": "#14161A",
      "primaryForeground": "#14161A",
      "secondaryForeground": "#F4F2EE",
      "muted": "#F4F2EE",
      "mutedForeground": "#343A44",
      "accentForeground": "#14161A",
      "destructive": "#FF5C5C",
      "destructiveForeground": "#14161A",
      "border": "#343A44",
      "input": "#343A44",
      "ring": "#14161A",
      "chart1": "#2BD9C4",
      "chart2": "#D63F0A",
      "chart3": "#6FE08A",
      "chart4": "#FFB020",
      "chart5": "#A3AAB5",
      "sidebar": "#F4F2EE",
      "sidebarForeground": "#14161A",
      "sidebarBorder": "#343A44",
      "sidebarPrimary": "#FF5A1F",
      "sidebarPrimaryForeground": "#14161A",
      "sidebarAccent": "#343A44",
      "sidebarAccentForeground": "#F4F2EE",
      "sidebarRing": "#14161A"
    },
    "dark": {
      "primary": "#FF5A1F",
      "secondary": "#343A44",
      "accent": "#2BD9C4",
      "background": "#14161A",
      "foreground": "#F4F2EE",
      "card": "#1E2228",
      "cardForeground": "#F4F2EE",
      "popover": "#1E2228",
      "popoverForeground": "#F4F2EE",
      "primaryForeground": "#14161A",
      "secondaryForeground": "#F4F2EE",
      "muted": "#343A44",
      "mutedForeground": "#A3AAB5",
      "accentForeground": "#14161A",
      "destructive": "#FF5C5C",
      "destructiveForeground": "#14161A",
      "border": "#343A44",
      "input": "#343A44",
      "ring": "#2BD9C4",
      "chart1": "#2BD9C4",
      "chart2": "#FF5A1F",
      "chart3": "#6FE08A",
      "chart4": "#FFB020",
      "chart5": "#A3AAB5",
      "sidebar": "#14161A",
      "sidebarForeground": "#F4F2EE",
      "sidebarBorder": "#343A44",
      "sidebarPrimary": "#FF5A1F",
      "sidebarPrimaryForeground": "#14161A",
      "sidebarAccent": "#1E2228",
      "sidebarAccentForeground": "#F4F2EE",
      "sidebarRing": "#2BD9C4"
    }
  },
  "fontFamily": {
    "sans": [
      "Inter",
      "sans-serif"
    ],
    "serif": [
      "Space Grotesk",
      "sans-serif"
    ],
    "mono": [
      "JetBrains Mono",
      "monospace"
    ]
  },
  "radius": "12px",
  "spacing": "4px",
  "foundation": {
    "brand": {
      "asphalt": "#14161A",
      "garage": "#1E2228",
      "border": "#343A44",
      "chalk": "#F4F2EE",
      "muted": "#A3AAB5",
      "orange": "#FF5A1F",
      "orange-dark": "#D63F0A",
      "teal": "#2BD9C4",
      "warning": "#FFB020",
      "danger": "#FF5C5C",
      "success": "#6FE08A"
    },
    "space": {
      "1": "4px",
      "2": "8px",
      "3": "12px",
      "4": "16px",
      "6": "24px",
      "8": "32px"
    },
    "radii": {
      "control": "12px",
      "card": "20px",
      "pill": "999px",
      "app-icon": "22.5%"
    },
    "type": {
      "display": {
        "size": 56,
        "line": 60,
        "weight": 700,
        "tracking": -1
      },
      "h1": {
        "size": 32,
        "line": 38,
        "weight": 700
      },
      "h2": {
        "size": 22,
        "line": 28,
        "weight": 700
      },
      "h3": {
        "size": 20,
        "line": 26,
        "weight": 500
      },
      "body": {
        "size": 16,
        "line": 24,
        "weight": 400
      },
      "label": {
        "size": 14,
        "line": 20,
        "weight": 600
      },
      "caption": {
        "size": 13,
        "line": 18,
        "weight": 400
      },
      "mono-weight": 500,
      "stat-large": 52,
      "stat-medium": 28,
      "stat-unit-small": 12,
      "stat-unit-large": 20,
      "ride-card-stat": 26
    },
    "component": {
      "button": {
        "height": "48px",
        "padding-x": "28px"
      },
      "touch-min": "48px",
      "border": "1px",
      "focus-width": "2px",
      "focus-offset": "2px",
      "icon-stroke": 2,
      "icon-size": "20px",
      "sidebar-width": "272px",
      "preview-width": "1120px",
      "swatch-height": "80px",
      "route-width": "4px",
      "ride-stat-size": "26px",
      "route-dot": "12px",
      "map-height": "240px",
      "ride-route-height": "96px",
      "chart-height": "200px",
      "grid-opacity": 0.24,
      "dash": "8px",
      "spinner-size": "24px",
      "skeleton-line": "16px",
      "empty-mark": "48px",
      "tab-bar-height": "64px",
      "avatar": "40px",
      "avatar-small": "32px",
      "avatar-large": "64px"
    },
    "logo": {
      "points": "10,52 10,12 30,36 50,12 50,40",
      "viewbox": "0 0 60 60",
      "stroke": 8,
      "dot-x": 50,
      "dot-y": 53,
      "dot-radius": 6,
      "default-size": 60,
      "min-size": "24px",
      "lockup-min": "96px",
      "gap-ratio": 0.3,
      "wordmark-ratio": 0.54
    }
  }
} as const;

export type Tokens = typeof tokens;
export default tokens;

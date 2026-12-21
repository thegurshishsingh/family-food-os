import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1rem",
        sm: "1.5rem",
        lg: "2rem",
      },
      screens: {
        "2xl": "1400px",
      },
    },
    screens: {
      xs: "390px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
    },
    extend: {
      fontFamily: {
        sans: ["DM Sans", "system-ui", "sans-serif"],
        serif: ["Fraunces", "Georgia", "serif"],
      },
      height: {
        header: "var(--header-height)",
        "header-btn": "var(--header-btn-height)",
        "header-icon": "var(--header-icon-btn)",
      },
      width: {
        "header-cta-xxs": "var(--header-cta-w-xxs)",
        "header-cta-xs": "var(--header-cta-w-xs)",
        "header-cta-md": "var(--header-cta-w-md)",
        "header-icon": "var(--header-icon-btn)",
      },
      minWidth: {
        "header-login": "var(--header-login-min)",
      },
      maxWidth: {
        "header-login-xs": "var(--header-login-max-xs)",
        "header-login-md": "var(--header-login-max-md)",
        "header-brand-xs": "var(--header-brand-max-xs)",
        "header-brand-md": "var(--header-brand-max-md)",
      },
      minHeight: {
        header: "var(--header-height)",
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        sage: {
          DEFAULT: "hsl(var(--sage))",
          light: "hsl(var(--sage-light))",
          dark: "hsl(var(--sage-dark))",
        },
        warm: {
          DEFAULT: "hsl(var(--warm))",
          light: "hsl(var(--warm-light))",
        },
        cream: "hsl(var(--cream))",
        hero: {
          "moss-light": "hsl(var(--hero-moss-light))",
          "moss-deep": "hsl(var(--hero-moss-deep))",
          "amber-deep": "hsl(var(--hero-amber-deep))",
          cream: "hsl(var(--hero-cream))",
          "sage-tint": "hsl(var(--hero-sage-tint))",
          "sky-tint": "hsl(var(--hero-sky-tint))",
          "sky-ink": "hsl(var(--hero-sky-ink))",
          brown: "hsl(var(--hero-brown))",
        },
        charcoal: "hsl(var(--charcoal))",
        "holiday-gift": "hsl(var(--holiday-gift))",
        "gift-champagne": "hsl(var(--gift-champagne))",
        coral: {
          DEFAULT: "hsl(var(--coral))",
          light: "hsl(var(--coral-light))",
        },
        sky: {
          DEFAULT: "hsl(var(--sky))",
          light: "hsl(var(--sky-light))",
        },
        violet: {
          DEFAULT: "hsl(var(--violet))",
          light: "hsl(var(--violet-light))",
        },
        lemon: {
          DEFAULT: "hsl(var(--lemon))",
          light: "hsl(var(--lemon-light))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "float": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "0.8" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.6s ease-out forwards",
        "float": "float 6s ease-in-out infinite",
        "float-slow": "float 8s ease-in-out infinite",
        "pulse-soft": "pulse-soft 4s ease-in-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;

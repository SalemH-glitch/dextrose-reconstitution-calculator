# Dextrose Calculator — Pharmacy Mixing Tool

A focused single-page web application for calculating dextrose solution mixtures in hospital pharmacy settings. Designed for TPN preparation, pediatric fluids, and NICU solutions.

## Features

### Mode A — Stock to Target %
Dilute a concentrated dextrose stock to a lower target concentration.
- Input: Stock %, target %, final volume, diluent type
- Output: Volume of stock and diluent needed
- Supports SWFI, 0.9% NS, and 0.45% NS as diluents
- Example: Make 100 mL of D15W from D50W

### Mode B — Mix Two Solutions
Find the resulting concentration when two known dextrose solutions are combined.
- Input: Concentration + volume for each solution
- Output: Final dextrose % and volume
- Example: 50 mL D50W + 50 mL D10W = 100 mL D30W

### Mode C — Dextrose + Saline
Mix a dextrose stock with Normal Saline to prepare a dextrose-in-saline solution.
- Input: Stock %, target dextrose %, final volume, saline type
- Output: Volumes of D50W and NS to mix, final NaCl concentration
- Example: Make 1000 mL of D5 in NS from D50W + 0.9% NS

## Quick Presets
- Stock solutions: D10W, D25W, D50W, D70W
- Target concentrations: D5W, D10W, D12.5W, D15W, D20W, D25W, D30W
- Common volumes: 50, 100, 250, 500, 1000 mL

## Validation & Warnings
- Error if target concentration exceeds stock
- Warning for volumes under 0.5 mL (difficult to measure accurately)
- Warning for uncommon concentrations
- NaCl dilution notice in Mode C when final [NaCl] differs significantly from nominal

## Formula Used

**Simple dilution (Mode A with SWFI):**
```
C₁ × V₁ = C₂ × V₂
```

**Two-component mixing (Modes B & C):**
```
C₁×V₁ + C₂×V₂ = C_final × V_final
```

## Running Locally

No build step or server required. Open `index.html` directly in a browser:

```bash
open index.html
```

Or serve with any static server:

```bash
npx serve .
python3 -m http.server 8080
```

## Hosting on GitHub Pages

1. Push the repository to GitHub
2. Go to Settings → Pages
3. Set source to the `main` branch, root directory
4. The app will be available at `https://<username>.github.io/<repo>/`

## File Structure

```
dextrose-calculator/
├── index.html       # Single-page app structure
├── styles.css       # Professional healthcare UI styling
├── calculator.js    # Calculation logic and UI rendering
└── README.md        # This file
```

## Disclaimer

For use by licensed pharmacy professionals only. Always verify calculations independently before compounding. This tool does not replace professional judgment or institutional protocols.

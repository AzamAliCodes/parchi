# Price table

`src/data/janaushadhi.json` ships empty (`"datasetVersion": "not-loaded"`) until the
government price list is added. The application then shows "Price list not loaded" and
no prices.

## Loading it

1. Open https://janaushadhi.gov.in/product-portfolio/product-mrp-list in a browser and
   use its download button.
2. Save the PDF in `scripts/source/`.
3. Run `python scripts/pdf-to-csv.py scripts/source/<file>.pdf` (needs `pdfplumber`).
   It writes `scripts/source/janaushadhi-raw.csv`, or stops if the columns are not as
   expected. It has been tried on the PIB annexure's layout, not on the portal's file.
4. Run `npm run build:prices -- YYYY-MM-DD`, giving the list's own date.
5. Check `scripts/output/unparsed.txt`, then commit `src/data/janaushadhi.json`.

`scripts/source/` is gitignored. Keep a copy of the raw file elsewhere.

The government's published annexure (31 Dec 2025) lists names and pack sizes but **no prices**, so it cannot
be used on its own. Measured against names extracted from it, the parser understood about
77 percent of rows. The rest are mostly injections and liquids quoted per volume (which
a composition without a volume cannot price safely), non-drug products and complex
combinations. If the real list parses below 85 percent, add `--accept-partial`; the
coverage is then shown in the interface.

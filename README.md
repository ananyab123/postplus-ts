# Post-PLUS planner

A calm, accessible calculator for professional and graduate students. It shows how much of school costs falls outside the new federal loan limits (Grad PLUS ended July 1, 2026), then compares Tiered Standard and RAP repayment month by month using your expected income.

Everything runs in the browser. There is no server and nothing is sent anywhere.

## Run it locally (VS Code)

1. Install Node.js 22 or newer.
2. Open this folder in VS Code and open the terminal.
3. `npm install`
4. `npm run dev` and open the address it prints.
5. `npm test` runs the calculation tests. `npm run build` type-checks and writes one self-contained `dist/index.html`.

## Where things are

- `src/calc.ts` all of the math (loan limits, Tiered Standard, RAP simulation). No DOM code, so it is easy to test.
- `src/calc.test.ts` tests. Add one whenever you change a rule.
- `src/main.ts` the form, results and chart.
- `src/style.css` the look. Colors are CSS variables at the top, with a dark version.

## Put it on GitHub and deploy it

1. Create an empty repository on github.com (for example `post-plus-planner`).
2. In the project folder: `git init`, `git add .`, `git commit -m "First version"`, `git branch -M main`, then the two lines GitHub shows you (`git remote add origin ...` and `git push -u origin main`).
3. On GitHub open Settings, then Pages, and set Source to "GitHub Actions".
4. Every push to `main` now runs the tests, builds, and publishes. The site appears at `https://YOUR-NAME.github.io/post-plus-planner/`.

Other hosts work too: Netlify, Vercel and Cloudflare Pages all accept "build command `npm run build`, output folder `dist`".

## Keep the rules current

The loan limits, interest rate, Tiered Standard tiers and RAP formula change with law and regulation. They live at the top of `src/calc.ts`. Recheck them against studentaid.gov every few months and update the tests.

## Before real users

Have someone qualified review the disclaimer wording. Add a payment or signup link by setting `EARLY_ACCESS_URL` in `src/main.ts`.

# Payday Budget Pro

An installable PL/EN budget app built around salary cycles, with variable pay, recurring and one-off bills, spending plans, savings, charts and JSON backup.

## Use

Open https://eLdotKa.github.io/payday-budget-pro/ . On iPhone, open in Safari and add to the Home Screen. No ChatGPT account is required.

## Move your existing budget

Export JSON from the old app, then import it in Settings on this new address. Data is local to each browser and origin. Keep the old copy until the new totals match. Moving the code does not transfer budgets or PINs.

## Privacy

No personal budget data, exports or credentials are included in this repository. Budgets are stored in IndexedDB on the device, not on GitHub. Enable a 6–12 digit PIN in Settings to encrypt local data using AES-GCM and PBKDF2. Use a long, unpredictable PIN; short numeric PINs offer limited protection against offline guessing. Keep JSON backups safe: exports are not encrypted. A forgotten PIN cannot be recovered.

## Reminders

The app prompts for new pay when opened on or after payday. Settings can export a one-time calendar reminder. Background Web Push is not configured; GitHub Pages alone cannot schedule and send push notifications. There is no live bank connection or cross-device sync.

## Hosting and testing

GitHub Pages serves the repository root from `main`. No build or dependencies are required. Run `node balance-vault.test.mjs` to test budget calculations and encryption.

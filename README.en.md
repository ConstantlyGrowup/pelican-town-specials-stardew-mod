# Pelican Town Specials · 鹈鹕镇新菜单

[简体中文](README.md) | [English](README.en.md)

> Turn the dishes you make into the next menu in Pelican Town.

![Pelican Town Specials v2.0 Overview Pixel Comic Poster](docs/promo/readme-comic-poster-zh.png)

Snap a photo of a real dish for Gus to design, or paint a **16×16 pixel dish with 0 Tokens**, lay out a book-spread menu, and **install the mod straight into Stardew Valley's `Mods` folder in one click**.

<details>
<summary>📖 Expand 5 Pixel Comic Feature Cards (Chinese Promo Series)</summary>

<p align="center">
  <img src="docs/promo/social-01-cover-zh.png" alt="Cover: Bring real dishes into Stardew Valley" width="48%" />
  <img src="docs/promo/social-02-create-dish-zh.png" alt="Two creation modes: Ask Gus and 0-Token Blueprint Studio" width="48%" />
</p>
<p align="center">
  <img src="docs/promo/social-03-fishing-collections-zh.png" alt="Fishing Break, Willy's Shop, and Platinum Achievement Bonus" width="48%" />
  <img src="docs/promo/social-04-menu-share-zh.png" alt="Book-Spread Menus, Author Signature, and Deduplicated Sharing" width="48%" />
</p>
<p align="center">
  <img src="docs/promo/social-05-oneclick-mod-zh.png" alt="3-Step One-Click Install into Stardew Valley Mods" width="48%" />
</p>

</details>

## Download & Launch

No Python or Node.js required. Grab **v2.0.0** from [Releases](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/releases/latest):

- **Installer (Recommended)**: `PelicanTownSpecials-Setup-v2.0.0.exe` (per-user, no admin rights).
- **Portable ZIP**: `PelicanTownSpecials-windows-x64-v2.0.0.zip` (extract and run `PelicanTownSpecials.exe`).

Opens a standalone frameless desktop window (Edge WebView2); workspace data lives in `%LOCALAPPDATA%\PelicanTownSpecials\workspace`. Click `?` in the top bar for the 7-page pixel guide, or `中 / EN` to switch language.

![Home page with carved oak carousel and quick portals](docs/screenshots/01-home-carousel.png)

## First-Time Setup

- **Out of the Box**: Pre-seeded showcase dishes/menus and 3 **0-Token sample dishes** let you try the full workflow immediately.
- **Public Trial**: Click **"Try without configuring"** for **2 base free generations** (+1 bonus upon unlocking **"Pelican Town's Thanks"**). Only fully succeeded runs deduct a credit.
- **Your Own Dual-Channel API**: Configure **Chat & Vision** and **Image Generation** separately (or reuse chat settings).

![Dual-channel AI service and public trial settings](docs/screenshots/02-settings-dual-channel.png)

## Create a Dish

Upload a photo or pick a 0-Token sample dish, then choose **Ask Gus** or **Blueprint Mode** (up to 3 concurrent tasks).

![Create page with zero-token sample dishes](docs/screenshots/03-create-entry.png)

### Ask Gus

- Analyzes your photo into a Stardew dish with local-RAG + LLM-verified ingredients, stats, pixel icon, and optional Stardew tooltip preview.
- Includes a two-column fishing waiting hub (exit anytime to view results) and Gus memory after saving 2+ dishes.
- Replace a bad photo **in place** on low-confidence errors, or resume completed steps if a service times out.

![Ask Gus result with Stardew attribute preview](docs/screenshots/04-ask-gus-result.png)

### Blueprint Mode (0-Token Pixel Studio)

- Paint 16×16 pixel dishes **with no photo and zero tokens** straight for your menus.
- Drag, scale, and rotate garnish stickers right on the canvas while previewing the live Stardew stat card.

![Blueprint Studio 2.0 with live Stardew stat tooltip](docs/screenshots/05-blueprint-studio.png)

## Cookbook & Fishing Break

Manage everything across three Cookbook tabs:

- **Dishes**: Newest first, 8 per page, preview/download assets, single or batch delete, and pick dishes to pack.
- **Fish Codex & Willy's Shop**: Track 8 fish species and redeem coins for decorative dish badges.
- **Achievements & Stickers**: **9 achievements** + 6 blueprint stickers; unlocking all 8 base achievements and all 4 Willy's Shop badges awards **"Pelican Town's Thanks"** (+1 bonus public trial credit).

![Three-tab Cookbook with detail preview](docs/screenshots/06-cookbook-collections.png)

Open the standalone **Fishing Break** tab anytime — it shares the same codex and coin wallet as the Ask Gus waiting corner.

![Standalone Fishing Break page and fish codex](docs/screenshots/08-fishing-break.png)

## Menu Studio & Pack the Menu

Select dishes in the Cookbook to **Pack the Menu**, or design themed menus in **Menu Studio**:

- **4 Paper Templates & Layouts**: Grid, freeform, and classic text-only styles; per-menu name/price edits carry into the exported mod.
- **Author Name & Book-Spread Flipping**: Optional author name flows to canvas, poster, `.ptsmenu`, and mod manifest; 2 pages open as a spread, **3+ pages flip like a real book**.
- **Poster & Friend Sharing**: Export high-res PNG posters or `.ptsmenu` packages with unboxing animation and **menu + dish fingerprint deduplication**.

![Menu Studio two-page spread and author name](docs/screenshots/07-menu-studio-spread.png)

## Bring It In-Game

Click **View pixel installation guide** on **Bring It In-Game** to jump directly to Page 6:

1. Auto-detects Steam (multi-library) / GOG installs, or **drag a desktop shortcut (`.lnk` / `.url`)** / click **Browse folder**.
2. Checks 3 lights: **Stardew Valley**, **[SMAPI](https://smapi.io/)**, and **[Content Patcher 2.9.0+](https://www.nexusmods.com/stardewvalley/mods/1915)**.
3. Click **Install to Stardew Mods** for safe atomic install/update (or download the ZIP to extract `[CP]` manually).
4. Click **Launch with SMAPI** and cook your new dishes in the farmhouse kitchen! (For Steam playtime/achievements, follow the [official SMAPI guide](https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows).)

![One-click install and three-light prerequisite check](docs/screenshots/09-bring-in-game-oneclick.png)

![In-game Stardew Valley recipe tooltip](docs/screenshots/10-in-game-tooltip.png)

## Privacy & Requirements

- All drafts, dishes, menus, fishing stats, achievements, and images stay local. Dish photos are sent only to your configured provider when you trigger generation.
- Personal API keys live solely in Windows user environment variables (`PTS_OPENAI_CHAT_API_KEY` / `PTS_OPENAI_IMAGE_API_KEY`, legacy `PTS_OPENAI_API_KEY` fallback) — never in JSON, logs, or diagnostic bundles.
- **OS**: 64-bit Windows 10 / 11. **Game target**: Stardew Valley 1.6.15 + SMAPI + Content Patcher 2.9.0.
- Issues: [GitHub Issues](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/issues) (never post API keys). Third-party notices are in `THIRD_PARTY_NOTICES.txt`.

For source builds and tests, see the collapsible section in [README.md](README.md).

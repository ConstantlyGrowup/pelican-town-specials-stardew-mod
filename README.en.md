# Pelican Town Specials · 鹈鹕镇新菜单

[简体中文](README.md) | [English](README.en.md)

> Turn the dishes you make into the next menu in Pelican Town.

![Pelican Town Specials v2.0 Overview Pixel Comic Poster](docs/promo/readme-comic-poster-zh.png)

**Pelican Town Specials (鹈鹕镇新菜单)** is a local-first Windows desktop studio for creating custom *Stardew Valley* recipe mods (SMAPI + Content Patcher). Snap a photo of a real dish for Gus to analyze, or paint a **16×16 pixel dish with 0 Tokens**, lay out multi-page book-spread menus, exchange `.ptsmenu` packages with friends, relax with riverside fishing to earn dish badges, and **install your mod directly into Stardew Valley's `Mods` folder in one click**.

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

---

## What's New in v2.0.0

- **Pixel Tavern Desktop App**: Standalone frameless desktop window powered by Windows' built-in Microsoft Edge WebView2, warm walnut & malt-cream tavern styling, tactile pixel controls, and a carved Stardew oak-framed 3-theme homepage carousel.
- **Ask Gus & Blueprint Mode 2.0**:
  - **Ask Gus**: Upload a real food photo and let Gus design the recipe, local-RAG + LLM-verified Stardew ingredients, stats, pixel icon, and optional Stardew attribute preview card. Includes checkpoint resume, 500-char regeneration instructions, and **in-place photo replacement** if a photo fails confidence checks.
  - **Blueprint Mode (0-Token Pixel Studio)**: Paint 16×16 pixel dishes from scratch **without uploading a photo or spending tokens**, drag/scale/rotate garnish stickers directly on the canvas, and preview real-time Stardew stat tooltips.
- **Menu Studio & Friend Sharing**: 4 themed pixel paper templates, classic text-only & grid/freeform layouts, **two-page spread book flipping** for 3+ pages, optional **custom menu author name**, high-res poster PNG export, and `.ptsmenu` package import/export with unboxing celebration and **menu + dish fingerprint deduplication**.
- **Fishing Break, 3-Tab Cookbook & Achievement Rewards**: Play the Stardew-style fishing minigame inside the unified two-column Ask Gus waiting hub (exit anytime to view results) or via the standalone **Fishing Break** tab. Browse **Cookbook Dishes**, **Fish Codex & Willy's Badge Shop**, and **9 Achievements & Sticker Wall** — unlocking all 8 base achievements plus all 4 Willy's Shop badges awards **"Pelican Town's Thanks"** and grants **+1 bonus public trial credit**.
- **One-Click Install to Stardew Valley & 7-Page Pixel Guide**: Auto-detects Steam (multi-library) and GOG installs, supports dragging desktop shortcuts (`.lnk` / `.url`), runs a 3-light prerequisite check (Game / SMAPI / Content Patcher), installs/updates packs safely into `Mods/`, and launches directly through SMAPI. Click `?` in the titlebar anytime to read the built-in 7-page pixel illustrated guide.
- **Dual-Channel AI Settings & Ready Out of the Box**: Configure Chat/Vision and Image Generation channels independently (or share one endpoint). Includes seeded showcase dishes/menus, 3 zero-token sample dishes, and **2 base public trial credits** (+1 bonus upon completing all badges).

---

## Download & Launch

No Python, Node.js, or Git required for end users. Download **v2.0.0** from [GitHub Releases](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/releases/latest):

- **Installer (Recommended)**: Run `PelicanTownSpecials-Setup-v2.0.0.exe` (installs per-user to `%LOCALAPPDATA%\Programs\PelicanTownSpecials`, no admin rights needed).
- **Portable ZIP**: Extract `PelicanTownSpecials-windows-x64-v2.0.0.zip` anywhere and double-click `PelicanTownSpecials.exe`.

Workspace data is stored locally at `%LOCALAPPDATA%\PelicanTownSpecials\workspace`. Switch between **中文 / English** anytime from the top title bar or Settings.

---

## First-Time Setup

### Option 1: Try Without Configuration

- **Zero-Token Onboarding**: Explore pre-seeded showcase dishes & menus right away, or try the 3 zero-token sample dishes on the Create page without spending any credits.
- **Built-In Public Trial**: In **Settings**, click **"Try without configuring"** to enable **2 base free AI generations** (plus **+1 bonus generation** upon unlocking **"Pelican Town's Thanks"**). Only fully succeeded generations consume a credit; failed or cancelled runs never charge you.

### Option 2: Configure Your Own OpenAI-Compatible Services

1. Open **Settings** and configure the **Chat & Vision** channel (Base URL, vision model, text model) and **Image Generation** channel (Base URL, image model), or tick **"Reuse chat service settings"**.
2. Save your API key(s). Keys are written only to your current Windows user environment variables (`PTS_OPENAI_CHAT_API_KEY` / `PTS_OPENAI_IMAGE_API_KEY`, with legacy `PTS_OPENAI_API_KEY` fallback) and are **never** stored in JSON files, logs, or diagnostic bundles.

---

## Bring It In-Game

1. Close *Stardew Valley* and verify your **Mods folder** in **Bring It In-Game** (auto-detected from Steam/GOG, or drag a desktop `.lnk`/`.url` shortcut / click **Browse folder**).
2. Check the 3 prerequisite lights: **Stardew Valley**, **[SMAPI](https://smapi.io/)**, and **[Content Patcher 2.9.0+](https://www.nexusmods.com/stardewvalley/mods/1915)**. Need help? Click **View pixel installation guide** to jump directly to Page 6.
3. Click **Install to Stardew Mods** — the app verifies file contents, safely installs or updates your menu pack without touching other mods, and avoids duplicate installs.
4. Click **Launch with SMAPI** (or launch via Steam if you configured SMAPI launch options) and cook your new dishes at the farmhouse kitchen!

You can also click **Download Mod ZIP** anytime to archive or install the `[CP]` folder manually.

---

## Privacy & System Requirements

- **100% Local Workspace**: Drafts, cookbook entries, menus, fishing stats, achievements, and images stay on your PC. Dish photos are sent only to the provider you configure when you explicitly trigger AI generation.
- **OS**: Windows 10 / 11 (64-bit).
- **Game Target**: Stardew Valley 1.6.15 + SMAPI + Content Patcher 2.9.0.
- **Report an Issue**: Open a [GitHub Issue](https://github.com/ConstantlyGrowup/pelican-town-specials-stardew-mod/issues) with your steps and error code (never post API keys).

Third-party notices are bundled in `THIRD_PARTY_NOTICES.txt`. For contributor build & test commands, see [README.md](README.md).

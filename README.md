![SignMaker Preview Thumbnail](https://github.com/XtraLqrge/SignMaker/blob/v2.19-beta/public/img/other-symbols/Banner.png)

### Important: The page for SignMaker v2.19 has moved to [hwysignmaker.com](https://hwysignmaker.com/).

SignMaker is a JavaScript-based app for creating highway guide signs. Based off of [Kurumi's Sign Maker](http://www.kurumi.com/roads/signmaker). Allows for the creation of highway guide signs in the style defined by the United States FHWA in their [MUTCD](https://mutcd.fhwa.dot.gov/kno_2009r1r2.htm).

The latest build prioritizes the sign before loading editor controls. See
[Mobile performance and SEO](docs/mobile-performance-round2.md) for measurements,
validation limits, and the standalone dev deployment command needed to avoid
Cloudflare Preview's forced `noindex` header.

See [the block editor and panel-placement update](docs/editor-layout-and-panel-dragging.md)
for vertical dragging, snapping and default-setting changes.

## Run and deploy

This project includes editable sources and a prebuilt `public/` directory. Serve
`public/` through a web server. For example, from the project root:

```sh
python3 -m http.server 8765 --directory public
```

Open `http://localhost:8765`. Use HTTP rather than opening `index.html` as a file,
so local assets, saved templates and downloads work normally.

After editing JavaScript or CSS in `public/`, or the canonical HTML in
`scripts/index.source.html`, regenerate the production files:

```sh
npm run build
npm test
```

These commands require Node 20 or newer and no npm dependencies. The build keeps
the source files, validates generated JavaScript, and produces hashed
assets, `public/index.html`, cache headers and `build-manifest.json`. Edit
`scripts/index.source.html` instead of the generated `public/index.html`.

For the existing Cloudflare Workers static-assets deployment, use
`npm run build` as the build command and `npx wrangler deploy` as the deploy
command. The included `wrangler.jsonc` serves `public/`. Keep the existing
production and preview branch settings in Cloudflare.

The UI fonts are included locally, with licenses in `docs/licenses/`. Normal
builds do not download fonts. See [performance notes](docs/performance.md) for
the measured bottlenecks, changes and optional browser checks.

The latest [mobile performance pass](docs/mobile-performance-round2.md) reduces startup
downloads and work, with 39 passing regression checks. The optional browser
check supports a phone viewport with
`npm run test:browser -- http://localhost:8765 --mobile`.

While the other versions of SignMaker exist, this one attempts to recreate almost all of the existing signs inside the US, Canada, and eventually worldwide. Features include:

* Highway Gothic and Clearview fonts (with searchable font lists, adjustable spacing, and fraction formatting)
* Realistic arrows (SVG arrow designs with adjustable size, rotation, and alignment)
* Exit Only bands and Arrow-Per-Lane layouts (including split bands and CFX arrows)
* Diagrammatic arrows and roundabouts (draw lane splits and curves, or start with a roundabout layout)
* Subpanels (multiple sections within one sign face, with optional dividers, headers, and footers)
* Multiple and stacked panels (drag and snap panels into place, or add separate sign faces above and below)
* Panel styles and padding (set the face size, colors, borders, corners, and padding on each side, or make a diamond warning sign)
* Adjustable posts and supports (including FDOT ground posts, cantilevers, and overhead trusses)
* Advanced exit tabs (add multiple or nested tabs, use California inset tabs or Quebec exit markers, and save formatting profiles)
* Route shields with two banners (choose shield variants, add route numbers, or create reusable artwork with the Custom Shield Maker)
* Text, icons, toll logos, dividers, and flashing beacons (arrange them in rows and group, copy, or paste blocks)
* Variable message signs (make an entire VMS panel or add an individual message block with a realistic LED display)
* Presets and saved templates (save and reuse panels or whole posts, with support for template variants)
* Undo and redo, automatic saving in the browser, and customizable defaults and keyboard shortcuts
* Touch-friendly mobile editor (tap a sign to edit it, use simplified pickers, or show the whole post to reorder panels)
* PNG, SVG, and JSON export (download or copy selected panels or the entire post, and reopen editable JSON or SignMaker SVG files)

## How the sign makers compare

SignMaker v2.19 started as a fork of an early build of JKPotato-Computer's
SignMaker v2.2. The goal was to keep the project going by fixing bugs and
expanding the kinds of signs it could recreate. That early build traces back to
dki-os' SignMaker and Brendon Strowe's browser version. [First v2.19 commit](https://github.com/XtraLqrge/SignMaker-v2.19/commit/07eaa25bc17c36a055f60e0f37364738c8ee8854)

| Version or site | What it offers |
| --- | --- |
| SignMaker v2.19 (2026) | A sign editor for recreating specific highway signs and their supports. It has a block editor, lane-by-lane arrows, roundabout layouts, and dedicated controls for full sign assemblies. [SignMaker v2.19](https://hwysignmaker.com/) |
| JKPotato-Computer's SignMaker v2.2 (2026) | The branch v2.19 originally forked from has continued separately. It has its own block editor, shield groups that can use more than two banners, arrow-per-lane layouts, and a diagrammatic editor with roundabout presets. It exports PNG, SVG, or an editable `.signmaker` file. [SignMaker v2.2](https://github.com/JKPotato-Computer/SignMaker) |
| dki-os' SignMaker v1.0.2 (2021) | An early version in the SignMaker family. Its panel editor has fields for control cities, route shields, guide arrows, exit labels, and action messages. [SignMaker v1.0.2](https://dki-os.github.io/SignMaker/) |
| HighwaySignMaker.com | A template-based editor for quick mockups. It offers 12 sign blanks, up to three panels per assembly, Overpass lettering, browser saves, share links, and PNG and SVG downloads. [HighwaySignMaker.com](https://highwaysignmaker.com/) |

### Features specific to v2.19

* FDOT support presets (set truss height and panel length, or adjust the bend radius on Tampa monotubes)
* Panel placement with snap guides (drag panels horizontally or vertically and snap their edges or centers into alignment)
* Realistic full-panel variable message signs and blocks (render the entire face as an LED display with adjustable resolution, antialiasing, and a frame)
* On-sign diagrammatic arrow editing (place editable destination subpanels alongside the arrow drawing and open each roundabout exit's destination from the roundabout editor)
* Linked exit tab profiles (reuse the same formatting across tabs and adjust the spacing between nested tabs)
* Tap-to-edit on phones (tap the sign to edit it below the preview, or touch and hold in the whole-post view before dragging a panel into place)
* Reopen exported SVGs in SignMaker (the file includes the editable sign data along with the artwork)

### How the other editors hold up

After its highly anticipated release was repeatedly delayed, SignMaker v2.2 still feels unfinished. Bugs can interrupt ordinary edits. In the
2026 build we compared, reordering panel groups could leave the editor pointing
to a missing subpanel. The export preview also stalled when its external export
script failed to load. [v2.2 source](https://github.com/JKPotato-Computer/SignMaker/tree/main/js)

HighwaySignMaker.com looks completely AI-generated to us. For realistic
recreations of highway signs, skip it. Its own disclaimer describes its colors
and proportions as approximations and its route markers as generic shapes. Its
Overpass lettering only approximates the look of highway lettering.
[HighwaySignMaker.com's disclaimer](https://highwaysignmaker.com/legal/disclaimer/)

### Updates and feedback

SignMaker v2.19 receives regular feature updates and bug fixes. In November 2026,
changes landed on 17 days through November 28 across the main and beta branches.
Those changes included fixes for Safari icons, preview and export rendering, and
panel positioning. See the [main commit history](https://github.com/XtraLqrge/SignMaker-v2.19/commits/main/)
and [beta commit history](https://github.com/XtraLqrge/SignMaker-v2.19/commits/v2.19-beta/).

Bug reports, feedback, and feature suggestions are welcome in the
[SignMaker v2.19 Discord](https://discord.gg/dgqGZAeZvF).

## Acknowledgements

Forked from an early version of [JKPotato-Computer/SignMaker's v2.2](https://github.com/JKPotato-Computer/SignMaker),
which was forked from [dki-os/SignMaker](https://github.com/dki-os/SignMaker).
Originally created by [Brendon Strowe](https://github.com/BrenStro).
Inspired by [Kurumi's Sign Maker](https://kurumi.com/roads/signmaker/index.html).

Typefaces sourced from the:
* [Roadgeek 2005 Font Family by Michael Adams](https://n1en.org/roadgeek-fonts/)
* [ClearviewHwy by Don Meeker and James Montalbano](https://cofonts.com/clearview-font/)
* [OC Highway VAR from Otherwhere Collective](https://otherwherecollective.com/fonts/highway-var/)
* [VCR OSD Mono by Riciery Leal](https://www.dafont.com/vcr-osd-mono.font)

Route shields are sourced from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Blank_highway_shields).


## License

[GNU General Public License v3.0](https://www.gnu.org/licenses/gpl-3.0.txt)

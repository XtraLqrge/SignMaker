# Illinois support renderer

Pick a preset from the **IDOT** or **Illinois Tollway** group in Post Type.
The presets live in `public/js/IllinoisSupports.js` and register with the FDOT
renderer (`SignMakerFDOTSupports.register`), as the TxDOT presets do. Each is
drawn head on, the elevation a driver sees, in feet (1 rem = 12 in). Member
sizes scale with Post Thickness.

## IDOT

IDOT publishes sign structures as Bureau of Bridges and Structures cell
libraries (base sheets dated 5/15/2023) and in its Sign Structures Manual.
The aluminum span sheets are reproduced in IDOT contract plans.

| Preset | Sheets | What the drawing uses |
| --- | --- | --- |
| Span, aluminum truss | OS-A-1, OS-A-2, OS-A-6 ([general plan](https://apps.dot.illinois.gov/eplan/DESENV/091914/70A26-080/PLANS/11x17-091914-70A26-080-071-022.pdf), [truss details](https://apps.dot.illinois.gov/eplan/DESENV/091914/70A26-080/PLANS/11x17-091914-70A26-080-071-023.pdf), [support frame](https://apps.dot.illinois.gov/eplan/DESENV/061413/60J12-014/PLANS/11x17-061413-60J12-014-631-249.pdf)) | Four-chord box truss: Type I-A 4'-6" deep (II-A 5'-3", III-A 7'-0"), with uniform 4'-0"–5'-6" panels. Front and back vertical diagonals alternate, so every bay reads as an X. Verticals sit only at the ends of each unit, and chords end about 9½" past each support. The 10" pipe support frame's two legs lean together along the road, so the driver sees one leg. A W8×28, seen end-on, carries the lower chord 4" below it, U-bolts clamp both chords, and the leg tops out 7½" above the upper chord. |
| Cantilever, aluminum truss | [OSC-A](https://idot.illinois.gov/content/dam/soi/en/web/idot/documents/doing-business/specialty-lists/highways/bridges/cell-libraries/sign/alum-cantilever-sign.pdf) (Types I-C-A, II-C-A, III-C-A) | The same X-braced box truss on one steel post (16" for Type I, 24" for II and III; drawn 24"). Maximum lengths are 25, 30 and 40 ft. |
| Cantilever, steel truss | [OSC-S](https://idot.illinois.gov/content/dam/soi/en/web/idot/documents/doing-business/specialty-lists/highways/bridges/cell-libraries/sign/steel-cantilever-sign.pdf) (Types I-C-S, II-C-S, III-C-S) | Truss depth "b" is 54", 66" or 84" (drawn 66", Type II), with 36"–66" panels and pipe chords. Verticals sit at the ends and on each side of the post, and the truss reaches s + 3" past the post. |
| Monotube | [MONOTUBE-1](https://idot.illinois.gov/content/dam/soi/en/web/idot/documents/doing-business/specialty-lists/highways/bridges/cell-libraries/sign/monotube-sign.pdf) | Tapered arm with a center splice, pinned and clamped to two mast-arm poles (25 ft maximum) that rise 1'-0" above the arm under a removable cap. Spans reach 80 ft. |
| Dual monotube | DUALTUBE-1 (same file) | Two arms at least 3'-0" apart, with the signs centered on them. Poles are 28 ft maximum, and spans reach 100 ft. |

## Illinois Tollway

[Standard Drawings, Section F – Sign Structure (March 2026)](https://agency.illinoistollway.com/documents/20184/1777103/Section+F+-+Sign+Structure_Mar2026.pdf/08337dc9-1c67-6618-cdef-110d2283ef61?version=1.1&t=1774999240719&download=true)

| Preset | Drawing | What the drawing uses |
| --- | --- | --- |
| Span, aluminum truss | F1-16 | A triangular truss: two front chords and a rear chord at mid-depth (section A-A). Front diagonals zigzag with no verticals, and the rear diagonals in the inclined faces show through between them. Depth "h" runs 4'-6"–8'-10" (drawn 6'-0"), and panels "P" run 9'-0"–17'-6" (drawn 12'-0"). End, middle and end segments meet at flat-face splice flanges. Each end bears on twin HSS 12.75 or 14 columns spaced W apart along the road, seen as one column, on W8×28s. |
| Span, steel truss (DMS) | F17-11 | 7'-0" box truss with HSS 8.625 chords, X-braced 5'-0" panels with verticals, and splicing flanges between units, on round end posts. |
| Cantilever | F4-16 | Box truss with HSS chords, d = 5'-6"–7'-0" (drawn 7'-0"). Verticals sit at every panel point, the diagonals alternate direction, and the post is 18" or 24" (drawn 24"). |
| Butterfly (DMS) | F14-09 | 3'-9" × 7'-0" X-braced truss in two unequal units on a 24" center post, with 48"–66" panels. Listed under Center. |
| Monotube frame, mainline | F13-11 | Portal of round HSS 16 (spans to 70 ft) or HSS 18 (drawn). The beam runs 2'-6" past each column with ends cut at 45°, as far as the drawing allows. Bolted field splices sit inside each column, with an optional one at midspan, and 1'-0" brackets hang at each lane. |
| Monotube frame, AET ramp | F21-01 | HSS 12.75 portal (60 ft maximum) with junction boxes over the columns. |
| Monotube frame, AET ramp on barrier | F22-01 | As above, with each column on a concrete barrier foundation. |

## Settings

Truss presets show **Truss Height** and **Truss Panel Length**, which default
to the values above. Frames and monotubes hang their signs from the beam or
center them on the arms, so they have no truss settings.

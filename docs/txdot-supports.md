# TxDOT support renderer

Open Post Style, choose a position, and pick a preset from the **TxDOT**,
**TxDOT Houston**, or **TxDOT San Antonio** group in Post Type. The presets
live in `public/js/TxDOTSupports.js` and register with the FDOT renderer
(`SignMakerFDOTSupports.register`). They share its Post Type menu, mounting
line, drag behavior, restore path, and whole-post export.

Every preset is drawn head on, the elevation a driver sees. Dimensions come
from the sheets in feet (1 rem = 12 in). Member sizes scale with Post
Thickness, and 1 is the sheet size.

## Statewide standards

[TxDOT Traffic Standards index](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/tocpg.pdf)

| Preset | Sheets | What the drawing uses |
| --- | --- | --- |
| Sign bridge | [OSB-Z1](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/stds32.pdf), [OSBT(1)-21](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/osbt-21.pdf), [OSBC](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/stds46.pdf) | 4.5 × 4.5 ft four-chord angle truss, 5'-0" panels from each end with one to three 2'-6"–5'-0" panels at midspan. Dead load verticals at every panel point. Diagonals slope down toward midspan, and an odd center panel is X-braced (detail H). Each tower is two W-shape columns S apart along the road, so the near column hides the far one and the bracing. The webs run along the span (plan at truss bearing angle), so the driver sees the full 12" depth with both flanges edge-on. The column rises 10" above the top chord. |
| High-level sign bridge | [HOSB-Z1(1)-21](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/hosb-z1-21.pdf) | The same truss on taller towers (25–45 ft) with heavier columns, drawn as W18. |
| Sign bridge, single columns | [OSBC-SC-Z1](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/stds47.pdf) | Round reinforced-concrete column (30", 36" or 42"; drawn 36"), with its top ½D − 10¼" above the truss centerline. A W8×18 bearing beam (seen end-on) sits under the top chord on bearing plates, and a 4" × ⅜" friction collar wraps the bottom chord. |
| DMS sign bridge | OSB-Z1, [DMS(TM)-16](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/dms-tm-16.pdf) | DMS on Z brackets at the truss chords, plus a grated walkway between the DMS and the right tower with a 3'-6" three-cable handrail. DMS face styling is handled by Panel Style. |
| Cantilever | [COSS-Z1-10](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/stds61.pdf), [COSSD](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/stds66.pdf) | The 4.5 × 4.5 ft truss on a steel pipe tower (16"–30" OD; drawn 24"), capped with a ⅜" plate and vent plug. Connection plates are seen edge-on at each chord, with stiffeners. Panels run 5'-0" out from the tower and close with a 2'-6"–5'-0" panel. The diagonals rise toward the tower. |
| High-level cantilever | [HCOSS-Z1-21](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/hcoss-z1-21.pdf) | As above, on a 30" pipe for 25–45 ft towers. |
| DMS cantilever | COSS-Z1, DMS(TM)-16 | Cantilever with the DMS walkway toward the tower. |
| Double cantilever | COSSD (double cantilever) | Center pipe tower with the truss on both sides, diagonals rising toward the tower. |
| Monotube span | [MS(1)-22](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/ms-22.pdf) | 24" pipe posts bent through 90° at an 11'-0" radius (to the centerline), keeping at least 1'-3" of straight post. Bolted flange splices (2'-10" across, 2½" + 3½" thick) sit about 14' from each post, and the arm has up to four sections. 6" × 4½" hand holes are on the posts 2'-3" above the base and on the arm beside each splice. A span short enough to be all elbow has no splices. The sheet minimum is 40 ft. |
| Monotube cantilever | [MC(1)-22](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/mc-22.pdf) | One post, the same 11'-0" elbow, one splice, and a pipe cap at the free end. |
| Monotube DMS cantilever | [MDM(1)-07](https://ftp.txdot.gov/pub/txdot-info/cmd/cserve/standard/traffic/mdm.pdf) | 12'-0" bend radius, with a 3'-0" × 12'-3" walkway beside the DMS on S4×7.7 brackets with cable handrails. |

Sign bridges place the signs about the truss centerline (bottom edges about
0.46 × sign depth below it). The renderer centers the truss on the app's
mounting line, so taller signs extend up and down as usual.

## Houston District

[Houston District standards (2024)](https://ftp.txdot.gov/pub/txdot-info/hou/specinfo/2024/pdf/)

Cast-in-place concrete columns in three surface schemes, each for a sign
bridge (OSB), a left or right cantilever (COSS), and a braced tee (BTOSS,
listed under Center). The truss passes into the column. The driver sees the
column's narrow face. The "front elevation" on these sheets faces along the
span and shows the truss end-on.

| Scheme | Sheets | Face toward traffic |
| --- | --- | --- |
| Wave | OSB-WS-25, COSS-WS-25, BTOSS-WS-25 (HOU) | 3'-0" wide with convex long faces, and 2" × 1" reveals at 5'-0" centers that notch both edges. |
| Vertical | OSB-VS-25, COSS-VS-25, BTOSS-VS-25 (HOU) | 2'-3" wide. Half-round flutes (3", 4", 6" radii) stand proud of one side, with a "fractured granite" form liner (Scott Systems No. 110). |
| Horizontal | OSB-HS-25, COSS-HS-25, BTOSS-HS-25 (HOU) | 2'-3" wide with 2" × 1" reveals at 2'-6" centers. |

Sign bridge columns are flush with the top of the chord angles. Cantilever and
braced-tee columns rise 3'-3" above the truss centerline. All chamfers are ¾".

**Sign bridge, towers in barrier** follows
[CTB(OSB-1)-24 (HOU)](https://ftp.txdot.gov/pub/txdot-info/hou/specinfo/2024/pdf/): the
roadway barrier flares to 6'-0"–7'-6" around each statewide OSB tower and is
2'-8" tall, with a vertical face at the structure.

## San Antonio District

[San Antonio District standards](https://ftp.txdot.gov/pub/txdot-info/sat/specinfo/)

| Theme | Sheets | Face toward traffic (the sheets' "side" view) |
| --- | --- | --- |
| Hill Country | [Hill Country Theme OSB](https://ftp.txdot.gov/pub/txdot-info/sat/specinfo/hill-country-theme-osb.pdf) (spans to 155 ft), [COSB](https://ftp.txdot.gov/pub/txdot-info/sat/specinfo/hill-country-theme-cosb.pdf) (spans to 40 ft) | 3'-0" deep with chiseled stone courses. Smooth bands are 3'-6" wide (1'-6" below the truss region and 1'-0" lower down), with an 11¼" smooth band under the truss and rough stone below the lower band. |
| Mission | [Mission Theme OSB](https://ftp.txdot.gov/pub/txdot-info/sat/specinfo/mission-theme-osb.pdf), [COSB](https://ftp.txdot.gov/pub/txdot-info/sat/specinfo/mission-theme-cosb.pdf) | 3'-0" deep with a 3'-10" cornice (detail A) at the top and 4'-3" below the truss. A 2'-0" band between beads (detail B) sits 6'-0" above grade, and a Scott System No. 177 "Random Stone" panel with a rounded top runs down the face. |

Both themes are painted Sherman Williams SW 6142 "Macadamia". Sign bridges
use a 5.5 × 5.5 ft truss, and cantilevers use the statewide 4.5 × 4.5 ft truss.

## Agencies and cities

No public standard sheets were found for overhead sign structures from the
North Texas Tollway Authority, Harris County Toll Road Authority, Central
Texas Regional Mobility Authority, or the Dallas, Fort Worth, Austin, and El
Paso districts. Dallas District's published traffic standards cover signal
mast arms and the statewide COSS foundation only. Those agencies and
districts use the statewide sheets above unless their project plans say
otherwise. Add a preset here when a published sheet becomes available.

## Settings

Truss presets show **Truss Height** and **Truss Panel Length** in Post Style.
They default to the sheet values: 4.5 ft (5.5 ft for San Antonio sign
bridges) and 5 ft. Values you set are saved with the sign as
`post.trussDepth` and `post.trussPanelLength`, and are kept across post type
changes.

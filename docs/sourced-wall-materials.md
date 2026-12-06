# Sourced wall materials

## Review and integration

The worktree branch is `codex/yardwork-sourced-materials`. Its committed base is `958857d67d567957d523b8ad939f9737c2e46441`. Its implementation baseline also includes the tracked and relevant untracked local source copied from Yardwork on December 3, 2026. The baseline tree is `f309705d3400b957b6636f60c008ba2beb9dc411`. The catalog database and generated files belong to the original checkout and are outside the patch.

The integration touches the existing Home Depot search, project schema, assembly inspector, electrical rough-in editor, shopping calculations and booklet. The subtype evidence schemas and estimators live in separate files. Compare the working tree to the baseline tree to review the implementation on top of the existing local work.

## Reproduce catalog import

With Node 22 or later, run the following commands from the implementation worktree. Use a scratch directory so the fixture and feed replay use an independent SQLite file.

```sh
export DATA_DIR="$(mktemp -d)"
npx tsx scripts/export-reviewed-wall-products.ts "$DATA_DIR/reviewed"
npm run catalog:import -- batch "$DATA_DIR/reviewed/manifest.json"
npm run catalog:import -- batch "$DATA_DIR/reviewed/manifest.json"
npm start
```

The manifest hashes the selected catalog records. On replay, the existing importer reports the same delivered records with zero updates. Search by exact model or Home Depot Internet number, save the listing, then use the assembly or rough-in editor. The record preserves original units, source links and dates. A project keeps the chosen source record when reopened. Pickup availability uses the existing dated store, ZIP and channel observations. Unknown or stale pickup checks leave the estimate intact.

## Drywall

Use the 144 × 96 in framed wall with a 28 × 80 in centered door and 12 ft framing stock in the measured wall fixture. Preview the front face with a ½ in floor gap and choose 4 × 10 ft UltraLight panels. The stock optimizer calls for three sheets, the joints total 164 inches, and the backing review places 126 screws. The finished area is `(144 × 95.5 − 28 × 79.5) / 144 = 80.04 sq ft`. The compound allowance is `80.04 × 10 / 1000 × 4 × 1.10 = 3.52 qt`, or two whole 3.5 qt tubs. Replacing the panel with 4 × 12 ft stock uses two sheets on the same opening. Widening the opening to 40 in and moving it 8 in right reduces the finished area to 73.42 sq ft and the compound to one tub. The course preview lists the full rough-opening deduction separately from the cutouts left in sheet blanks. [USG UltraLight submittal](https://www.usg.com/content/dam/USG/pdpmovedocuments/sheetrock-ultralight-panels-submittal-en-wb2501.pdf) · [USG compound submittal](https://www.usg.com/content/dam/USG/pdpmovedocuments/sheetrock-all-purpose-joint-compound-submittal-J1969.pdf) · [Home Depot 3.5 qt tub](https://www.homedepot.com/p/202329714)

Search Home Depot for `100321591` to exercise the Firecode X reference. Its ⅝ in thickness is outside this workflow for a dry, single-layer ½ in interior wall. Use the specified tested assembly when a rating is required. A lining with saved stock cuts, completed steps or linked work can require a manual fit review when a host wall changes. [Firecode X listing](https://www.homedepot.com/p/100321591)

## Electrical

Choose a receptacle and anchor it to the framed wall in the existing rough-in editor. Select the 18 cu in or 20 cu in Carlon new-work box. The sourced assembly pairs the single-gang box with a duplex receptacle and matching duplex plate. The 18 cu in listing sells a single box and the 20 cu in alternate is a 100-box case. A placed body can report a rough-opening overlap, a framing conflict or a drywall cutout to plan. A cable route can reference the Southwire 250 ft 14/2 NM-B roll. The estimate packs continuous route lengths including user allowances and keeps the measured jacket width separate. The Carlon B114RB old-work listing stays available as a reference. Site decisions on box fill, protection, circuitry and applicable code require qualified review. [ABB B118A](https://empower.abb.com/ecatalog/ec/EN_NA/p/B118A) · [Carlon 20 cu in case](https://www.homedepot.com/p/321828222) · [Leviton duplex receptacle](https://leviton.com/products/t5320-w) · [Southwire cable stock](https://www.southwire.com/wire-cable/building-wire/romex-sup-sup-brand-simpull-sup-sup-copper-type-nm-b-cable/p/28827455)

## Siding

Choose the back face of the same framed wall in Plan wall siding. Compare Ply Gem Transformations Double 4 and Double 4½ Dutch Lap. The respective panels expose 8 and 9 inches per two-lap panel and come in 24- and 22-panel cartons. The course diagram uses the selected exposure. Starter, J-channel and finish trim are estimated from their visible runs and 150-inch stock lengths. The net siding area before waste on the centered-door fixture is `(144 × 96 − 28 × 80) / 144 = 80.44 sq ft`. The 24-inch take-home sample stays a reference. Confirm corner treatment, wall layers, flashing, expansion gaps, lap and fastening details against the field condition. [Ply Gem specification guide](https://www.plygem.com/wp-content/uploads/shared/Widen%20Assets/Ply%20Gem%20Performance%20Collection%20Website/Technical%20Docs/Ply-Gem-Performance-Collection-Spec-Guide.pdf#page=13) · [Ply Gem installation guide](https://www.plygem.com/wp-content/uploads/shared/Widen%20Assets/Ply%20Gem%20Surfaces%20Website/Ply-Gem-Performance-Collection-Installation-Guide.pdf) · [24-inch sample listing](https://www.homedepot.com/p/303866775)

## Follow-up review

The Home Depot handoff originally wrote the full takeoff explanation into the 80-character purchase-purpose field. Adding either the compound or siding carton reproduced a validation error. The handoff now records a short wall-estimate purpose and keeps the full explanation in the note. After a revision, shopping and the handoff withhold superseded estimate quantities and surface them for review. Explicit manual quantities and the saved project records remain available.

The same wall was used to check an exact listing with deliberately conflicting drywall thickness, a Firecode X sheet outside the supported layout, an old-work electrical box, and a siding sample. The common comparison reads fractions and units and checks explicit dimensions against the reviewed item. An unavailable snapshot preserves demand and identifies the store shortage. A historical snapshot cannot be applied to the current purchase list. Only the exact drywall listing can contribute a price or stock count for a reviewed sheet.

The added Carlon B122A-UPC uses Home Depot Internet number `202546989` and Store SKU `254265` for the single box. Its reviewed body is 2¼ × 3¾ × 3½ inches. ABB states 22 cubic inches and the retailer highlight states 22.5 cubic inches. Yardwork preserves both source values for field review and uses the manufacturer's body dimensions for fit. [ABB product record](https://empower.abb.com/ecatalog/ec/EN_NA/p/B122A-UPC) · [Home Depot single box](https://www.homedepot.com/p/202546989)

For combined review, these are the main shared files to reconcile:

| Area | Files |
| --- | --- |
| Workshop navigation and catalog | `App.tsx`, `HomeDepotCatalogSearch.tsx`, `retailerCatalog.ts`, `model.ts` |
| Stock and shopping | `engine.ts`, `supplies.ts`, `handoff.ts`, `handoffPurchases.ts`, `ShoppingChecklist.tsx` |
| Electrical integration | `ElectricalRoughInEditor.tsx`, `electricalRoughIn.ts`, `electricalRoughInSchema.ts` |
| Guide and print | `AssemblyManual.tsx`, `BuildBooklet.tsx`, `illustratedGuide.ts`, `DrywallJointReview.tsx` |

The original wall patch also adds the product evidence, siding planner and takeoff, and drywall fitting. The editable plan and booklet use the same geometry. The illustrated export includes drywall sheet purchases and whole finishing packs alongside the box, cable and siding rows. The browser verification uses an isolated database with dated stock fixtures. Electrical cutouts, mounting and box fill still require field review. Siding remains an elevation and quantity plan.

### Verified on the measured wall

The drywall browser journey rejected the conflicting saved 8 ft listing and Firecode X, switched from 10 ft to 12 ft panels, and showed a stale Store 4409 check as historical. A newer zero-unit check remained a shortage of two sheets. The revised door reduced compound from two tubs to one. The project library reopened the updated panel and takeoff.

The combined journey rejected the old-work box and siding sample. It picked a Dutch Lap carton, added the 100-box case and sized the cable roll, then widened the doorway and re-anchored the outlet. Choosing B122A-UPC replaced the case with one single box in the checklist. Reopening the editable project retained the drywall and siding choices and yielded a seven-page booklet with two drywall sheets, one compound tub, the B122A-UPC and 73.78 sq ft of siding coverage. Editable import still appends an `imported` suffix to the title on each import; this is visible in the sample booklet.

### Window siding and opening trim

The optional window fixture is a 144 × 96 in wall with an 84 × 48 in opening at a 32 in sill, offset 6 in. The siding layout deducts 28 sq ft, leaving 68 sq ft. With Double 4 panels, eight inches of exposure divides the wall into 12 courses. Six rows use full-width blanks. The remaining six rows call for 24 in and 36 in cuts. Those cuts pack into three more 150 in blanks. The 10% allowance rounds nine blanks up to ten, which fits one 24-panel carton. [Ply Gem panel specification](https://www.plygem.com/wp-content/uploads/shared/Widen%20Assets/Ply%20Gem%20Performance%20Collection%20Website/Technical%20Docs/Ply-Gem-Performance-Collection-Spec-Guide.pdf#page=13) · [Home Depot PC4004H carton](https://www.homedepot.com/p/301837334)

The previous estimator counted three J-channel stock pieces because the sill appeared only as finish trim. The revised run has two 96 in wall edges, two 48 in window jambs, and two 84 in window runs. Each jamb can share one 150 in piece with a wall edge. The head and sill need one piece each, for four singles. The separate undersill trim is packed with the top-of-wall trim and needs two 150 in singles. The guide distinguishes the coincident sill pieces with dashed finish trim. The sourced estimate assumes a window without a built-in channel. Site cut allowances for miters and laps still require measurement. [Ply Gem J-channel instructions](https://www.plygem.com/wp-content/uploads/2021/12/PGPC-Installation-Guide-2022.pdf#page=36) · [Ply Gem undersill trim instructions](https://www.plygem.com/wp-content/uploads/2021/12/PGPC-Installation-Guide-2022.pdf#page=46) · [Home Depot VJC58104H single](https://www.homedepot.com/p/202666289) · [Home Depot VFT04H single](https://www.homedepot.com/p/202821191)

The Store 4409 browser fixture declares one VJC58104H single in stock. Shopping and purchase review therefore show four required with a shortage of three. A saved selection of three pieces surfaces one additional piece to add. The illustrated guide reports the same required stock quantity independently of availability. The follow-up delta starts at tree `421063ae53961980183c0bd133d76d788b9532df` and touches only siding takeoff, its illustration and product evidence, the measured fixture, and the associated checks.

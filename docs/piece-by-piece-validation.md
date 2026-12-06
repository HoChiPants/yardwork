# Piece-by-piece design and validation

The starting models are laid out one part at a time in `scripts/piece-by-piece-designs.ts`. Each part has its own dimensions, position, material and assembly phase. An AI edit starts only after the assembled model exists. The runner in `scripts/qualify-piece-by-piece.ts` calls the workshop edit flow with the live Codex provider. It checks the returned command, preview, applied geometry, guide and project round-trip. It also checks that a blocked collision and a discarded support-loss proposal leave the original geometry intact.

| Model | Intent and edit |
| --- | --- |
| Two-story dollhouse | Two open-front floors and four rooms. Shift the upper divider right 3 in. Try raising the second floor into the upper walls, then try lifting the roof off its seats. |
| Three-pot plant riser | Put separate decks on two runners. Move the center deck left 1 in. |
| Countertop tea tray | Fit a low lip and a divider onto a shallow bottom. Inset the lip ½ in. |
| Tabletop photo backdrop | Stand a vertical panel on a continuous base with two rear blocks. Move the right block inward 2 in. |
| Low entryway shoe rack | Carry an upper panel on two sides and a middle divider. Move the divider right 2 in. |
| Seed-starting carrier | Put two tray stops between retaining rails. Set 15 in clear between the stops while holding the first one fixed. |
| Tabletop record crate | Fit a tall back and a low front rail around a divider. Move the divider left 3 in. |
| Desktop mail sorter | Fit three freestanding dividers to a shared base. Move the middle divider right 1½ in. |
| Slatted boot scraper | Fit three slats across two ground runners. Move the middle slat forward ¾ in. |

The dollhouse target is **36 in wide × 24 in tall × 14 in deep**. The 14 in depth and ¾ in modeled sheet thickness are assumptions. Its two floor panels, roof, side panels, back panels and dividers use labeled sheet stock. The two bay widths change upstairs while the outer envelope stays fixed. Check the delivered plywood thickness, joint fit, racking resistance and tip stability on the intended surface. Inspect the finished edges, fastener exposure and coatings, and consider the child's age when selecting accessories. The model has open joinery and child-use review. [CPSC toy safety requirements](https://www.cpsc.gov/Business--Manufacturing/Business-Education/Toy-Safety/ASTM-F-963-Chart)

## Results

All nine revised models passed the measured geometry, stock-size, modeled support and assembly-approach checks exercised by the runner and reopened from the local project library. On the dollhouse, the upper divider moved 3 in right. Yardwork blocked the ¼ in second-floor lift because it entered the upper wall panels. The ½ in roof lift preview showed a broken bearing path and was discarded. The final concepts still have open connection details.

## What Yardwork checks

| Check | What it establishes |
| --- | --- |
| Retained solids and boundaries | Check for intersecting material, out-of-zone geometry when a zone is modeled, and clearance from recorded site faces. Face contact alone can be intentional. |
| Supports and assembly | Follow positive-area wood bearing toward the modeled floor. Compare affected contacts after an edit. The timeline tests each installation approach against the parts already placed. It tries straight alternatives when the default diagonal approach is obstructed and preserves a prescribed downward approach for rail-supported shelves. The workshop review, printed guide and workshop Markdown carry unresolved approach warnings. |
| Stock and cuts | Compare the actual blanks with stock dimensions and calculate cut layouts and allowances. The checkout, delivered thickness, observed kerf, defects and finish allowances still need field evidence. |
| Joinery and tools | Distinguish observed contact from saved fastening intent, followed by hardware fit, access and supported capacity checks when their inputs exist. Recheck affected decisions after changes to parts, positions or hardware. |
| Trades and code basis | Yardwork has project code context, modeled trade routes and specialized comparisons for selected details. Each comparison applies to a defined situation and needs its required facts. |

A straight approach evaluates modeled solids at one assembly step. Real clamp and hand space, rotation, flexible parts, temporary support and missing site obstacles still need review. A bearing path confirms modeled contact, while capacity depends on the load, material, connection and substrate.

## How to organize industry rules

Use a rule library keyed by project family and trade. Each check should store the applicable jurisdiction, code edition or manufacturer revision, section or product reference, required inputs with their sources, measurement tolerance, affected parts and the construction stage. Record the result and the revision against which it was checked. A geometry change, material substitution, source change or new site measurement should reopen the affected checks. Show the same status in the edit preview, Checks, cut and assembly handoffs.

| Family | Evidence the rules need |
| --- | --- |
| Dollhouses and other children's play items | Age and intended use, actual sheet and finish, accessible edges and projections, fasteners, small accessories and a physical stability check. Use the CPSC criteria as a hazard reference for this design. [CPSC toy safety guidance](https://www.cpsc.gov/FAQ/Toy-Safety) |
| Casework and light woodworking | Actual stock, allowable span and load, racking restraint, edge distances, fastening reach, hardware specifications and an assembly dry-fit. |
| Structural wood, decks and stairs | Adopted code and amendments, geometry, loading, lumber grade and condition, bearing, continuous load and restraint paths, and product-specific connector or anchor details. [American Wood Council design specification](https://awc.org/product/2024-nds/) |
| Plumbing, electrical and HVAC | Adopted code and amendments, verified routes and clearances, exact products, the trade-specific sizing or connection basis, and recorded tests or inspection before concealment. [Utah construction code adoption process](https://le.utah.gov/xcode/Title15A/Chapter1/15A-1-S204.html?v=C15A-1-S204_2025110620251206) |

Track whether each check is applicable, whether its inputs are complete, whether the model meets the check, and whether the actual installation was reviewed. This lets the guide show which steps are ready for a specific operation and which evidence is still missing.

## Reproduce the AI edit qualification

Run a Yardwork server with the Codex provider enabled on loopback. A signed-in Codex CLI is required. Set `YARDWORK_TRIAL_URL` to that server's address and run `npx tsx scripts/qualify-piece-by-piece.ts`. Set `YARDWORK_SAVE_TRIALS=1` to also save the nine revised projects to that server's library. The runner writes the original and revised editable files, revised guides and machine-readable results to the ignored `data/piece-by-piece-studies` directory by default.

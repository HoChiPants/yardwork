# Small detached ADU planning in Yardwork

Use **Open project → New detached ADU** to start fresh, or **Project settings → Add detached ADU workflow** to track a project that already has drawings, parts, or rough-in. Open **ADU build sequence** below the workspace, or find it in **Checks → Review ADU milestones**. The starter assumes one new detached dwelling and leaves the parcel, floor plan, structure, utilities and equipment unset.

1. In **Milestones → Open project code references**, save the region, parcel reference, authority, applicable date, and building-code path when known. Use the parcel reference consistently. Record planning and utility decisions before committing to a footprint or utility layout.
2. Import a surveyed site or architectural drawing for reference, or model the design from the coordinated drawings. Save the drawing revision. Record the building, structural and trade documents as they are reviewed.
3. In **Rough-in**, review saved electrical markers and cable routes, supported plumbing runs and fixture layout, and supported HVAC duct and fitting geometry together. Resolve the modeled conflicts shown in the ADU sequence. Include externally designed systems and undocumented field conditions in the coordination review.
4. Record the building and applicable trade permits, the required pre-cover inspections and testing, finals, and occupancy authorization. Get the actual sequence from the building authority. Foundation and underground stages can overlap. Schedule flashing, air barrier and rated assembly inspections before their respective work is covered or finished.
5. Use **Missing inputs and materials** for the outstanding work. It reports known gaps in the current workspace and provides editable tracking for site data, drawings, structural and trade setups, material specifications, quantities, buying, permits and closeout. Use notes for the owner, next action or source. Add project-specific items as needed.

The tracker and milestone evidence travel with the editable project and appear in Markdown and print. The milestone view shows the next outstanding gate. Changing the site basis, drawing revision or tracked model design reopens affected milestones and holds later ones for review. Keep the drawing revision current when an external plan, calculation or field condition changes. Retain original permit documents and inspection results with the job records.

## Building utility connections

The detached starter assumes electrical power and potable water reach the building and sanitary sewer leaves it. Open **ADU build sequence → Utility connections** to record the actual points and the drawing or field source. Use **Rough-in** to locate saved points beside the interior routes. Keep utility ownership, shared or separate service, tie-in authorization, and evidence in the source notes and utility milestone.

| Connection | Inputs to add | Yardwork comparison |
| --- | --- | --- |
| Electrical entry | Point, applicable service or feeder capacity, calculated load on the same basis, and source | Available amperage compared with the entered calculated load. Use the utility or electrical designer’s confirmed service basis. [Rocky Mountain Power service requirements](https://www.rockymountainpower.net/working-with-us/builders-contractors/electric-service-requirements.html) |
| Potable water entry | Point, nominal size, design flow, residual pressure at that flow, required pressure at the same point, and source | Available pressure compared with the target entered by the designer. The complete water design still accounts for fixture demand, elevation and system losses. [ICC water-piping sizing reference](https://codes.iccsafe.org/content/get-pdf/7852/Appendix_E.html) |
| Sanitary sewer outlet | Connection at the inside bottom of the pipe, nominal size, upstream invert, developed horizontal run, required slope for the size and code path, and source | Available fall is the upstream invert minus the outlet invert. Required fall is developed horizontal feet multiplied by the entered slope in inches per foot. Review grade along the whole route and confirm local tie-in and backwater requirements. [ICC sanitary drainage reference](https://codes.iccsafe.org/content/IRC2024P2/chapter-30-sanitary-drainage) · [Salt Lake City Public Utilities Development Services](https://www.slc.gov/utilities/contracts-and-construction/) |

The worksheet reports missing inputs and holds the utility milestone for a calculated shortfall. For the project design, confirm the correct adopted code and approved service limits before collecting permit evidence. The plumbing editor uses pipe centerline coordinates, so use the pipe dimensions and the approved detail when relating them to the sewer invert.

## Research basis

Reviewed December 1, 2026. Salt Lake City is a worked example of the research packet. Confirm the actual authority from the parcel before applying local requirements. Code editions, corrections, amendments and the applicable date should come from that authority.

| Area | What to obtain | Primary references |
| --- | --- | --- |
| Parcel eligibility | Survey and local zoning determination, including building separation, setbacks, lot coverage, height, easements, access, overlays and utility service. A standard plan can streamline the building design review. Salt Lake City still requires a site review. | [City zoning and ADU handbook](https://www.slc.gov/planning/zoning/) · [City standard ADU plans](https://www.slc.gov/buildingservices/accessory-dwelling-unit-information/) |
| Residential permit package | Scaled site plan, floor plans with openings and egress, elevations, foundation and framing details, coordinated trade design, energy compliance, applicable calculations and approvals. Confirm architectural or structural seal requirements and any geotechnical or stormwater requirements. | [City residential application checklist](https://www.slc.gov/buildingservices/residential-one-or-two-family-irc-login-checklist/) · [Utah code adoption effective July 1, 2026](https://le.utah.gov/xcode/Title15A/Chapter2/15A-2-S103.html?v=C15A-2-S103_2026050620260701) · [IRC building planning](https://codes.iccsafe.org/content/IRC2021P1/chapter-3-building-planning) |
| Structure | Parcel-specific soil and hazard design criteria. Confirm the load path for gravity, lateral and uplift forces through roof, walls, floor, anchorage and foundations. Identify designed openings and permitted penetrations on the structural sheets. | [City design criteria](https://www.slc.gov/buildingservices/2026/04/23/design-criteria-2/) · [ASCE Hazard Tool](https://www.asce.org/publications-and-news/asce-hazard-tool/about) |
| Trades | Obtain the utility and service decision, plumbing fixture and riser layouts, HVAC loads and equipment selection, ventilation and exhaust design, and electrical load and panel schedules. Coordinate equipment clearances, routes, structural penetrations and tested assemblies. | [City building and trade permits](https://www.slc.gov/buildingservices/apply-for-a-permit/) · [ACCA Manual J loads](https://www.acca.org/standards/technical-manuals/manual-j) · [ACCA Manual S selection](https://www.acca.org/standards/technical-manuals/manual-s) |
| Field approvals | Confirm responsible contractor and trade licensing as applicable. Retain approved plan revisions, inspection and release results before each cover or pour, required tests, final approvals and written occupancy authorization. | [City permitting process](https://www.slc.gov/buildingservices/permitting-process/) · [City inspection stages](https://www.slc.gov/buildingservices/building-inspections/inspection-codes/) · [City ADU contractor guidance](https://www.slc.gov/buildingservices/contractor-required-for-an-adu/) |

In Utah, the state adoption in effect on the review date lists the 2021 IRC, 2024 IPC and IMC, 2023 NEC and 2024 IECC. Confirm which residential provisions and amendments apply to the proposed work. [Utah Code §15A-2-103](https://le.utah.gov/xcode/Title15A/Chapter2/15A-2-S103.html?v=C15A-2-S103_2026050620260701)

## Yardwork coverage to extend

| System | Available for coordination | Needed for a complete ADU design in Yardwork |
| --- | --- | --- |
| Site and building | Imported drawing reference, outline and model measurements, project code references | Parcel and zoning calculations, whole-building room and egress checks, fire separation, envelope and energy review |
| Structure | Modeled part geometry, connections and component reviews for supported cases | Integrated dwelling gravity and lateral load paths, foundation design for site conditions, verified wall and roof assemblies and penetration coordination |
| Plumbing | Supported PEX runs, a saved fixture rough-in layout, gravity path review and water pressure records | Multiple-fixture network design, drain/waste/vent sizing, service and equipment sizing, full fixture and plumbing schedule |
| HVAC | Round duct routes, fittings, ports, limited takeoff and route coordination | Heating and cooling loads, equipment sizing, ventilation and exhaust design, airflow and balance, complete mechanical takeoff |
| Electrical | Devices, circuit labels, cable routes, geometry checks and material counts for modeled items | Service and feeder load calculations, circuit sizing and protection, grounding and bonding, panel schedule and required clearances |
| Construction | Milestone evidence, missing-item tracking, model-specific cut and material outputs | Whole-dwelling quantity and cost reconciliation, procurement schedule and field verification against the approved drawings |

Start with a measured parcel and a coordinated reviewed plan set. Future checks should be qualified on a real detached ADU and compare model results against those drawings. Use the permit record, design calculations and inspection results as the source of construction acceptance.

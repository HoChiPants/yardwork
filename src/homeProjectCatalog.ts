import type { BuildFixtureId } from "./buildFixtures";
import { shelfBinsSchema } from "./recipeSchemas";
import { projectImprovements, type ImprovementGoal, type ProjectImprovement } from "./homeProjectImprovements";

type IdeaGroup = {
  name: string;
  measure: string;
  ideas: readonly string[];
};

const groups: IdeaGroup[] = [
  {
    name: "Doors, openings & windows",
    measure: "Record the existing opening at several points, wall thickness, nearby switches or vents, and required clear passage. Identify the existing framing and what the opening must do.",
    ideas: [
      "Doorway-to-archway conversion | arched doorway, arches, rounded door opening, square doorway to arch, curved opening",
      "Arched wall niche | alcove, inset display", "Cased opening | trim a passage", "Kitchen pass-through window",
      "Dutch door", "Sliding barn door", "Pocket door", "French doors", "Bifold closet doors",
      "Hidden bookshelf door | Murphy door, secret room", "Flush panel door | jib door, concealed door",
      "Attic access hatch", "Transom window", "Interior borrowed-light window", "Storm door",
      "Window seat with storage | reading nook, bay window bench", "Interior shutters", "Window sill and apron",
      "Window casing", "Retractable screen door", "Basement egress window",
      "Weatherstrip a drafty door | weatherstripping, door sweep, stop drafts, air leaks",
    ],
  },
  {
    name: "Walls, trim & ceilings",
    measure: "Draw each wall or ceiling face with openings and obstructions. Record surface condition, finished edges, material thickness and which surfaces can accept fasteners.",
    ideas: [
      "Framed partition wall | stud wall, room divider wall", "Half wall | pony wall, knee wall",
      "Glass room divider", "Timber slat room divider", "Board-and-batten wall | board and batten, wainscot",
      "Picture-frame molding | box trim, wainscoting", "Shiplap wall", "Fluted accent wall",
      "Acoustic panel wall", "Peg rail", "Picture ledges", "Baseboard replacement",
      "Crown molding | coving", "Chair rail", "Wallpaper accent wall", "Painted color-block wall",
      "Drywall patch", "Coffered ceiling", "Tongue-and-groove ceiling", "Faux ceiling beams",
      "Drop ceiling | suspended ceiling", "Curtain pelmet | cornice box", "Recessed curtain track",
    ],
  },
  {
    name: "Storage, closets & built-ins",
    measure: "Measure the wall or alcove at the top, middle and bottom. Record the largest item to store, nearby trim and outlets, access for assembly, and available anchoring points.",
    ideas: [
      "Built-in bookcases | bookshelf wall, library wall, IKEA Billy hack", "Freestanding adjustable shelves | bookcase, shelf carcass",
      "Closet insert | closet organizer, wardrobe tower, hanging rods", "Walk-in closet system", "Sloped-ceiling wardrobe",
      "Linen cupboard", "Adjustable linen shelving", "Floating shelves", "Recessed wall shelves",
      "Media wall with cabinetry | entertainment center, TV built-in", "Alcove cabinets", "Under-stair drawers",
      "Under-stair coat closet", "Under-stair reading nook", "Mudroom lockers | coat cubbies",
      "Mudroom bench with shoe storage | entryway drop zone", "Closet-to-mudroom conversion | coat closet makeover",
      "Wall-mounted shoe cabinet", "Bike storage cabinet", "Vacuum and broom cupboard",
      "Toy storage cubbies", "Record cabinet | vinyl storage", "Hallway drop-zone cubbies",
    ],
  },
  {
    name: "Kitchen & dining",
    measure: "Draw the room and fixed services. Measure appliance and door swings, circulation, finished counter height and clearances. Record appliance model numbers where fit depends on them.",
    ideas: [
      "Kitchen base cabinet", "Wall cabinet", "Drawer base cabinet", "Inset cabinet doors", "Cabinet refacing",
      "Kitchen island", "Peninsula with seating", "Pantry shelving | walk-in pantry", "Walk-in pantry cabinetry",
      "Pull-out pantry | tall rollout", "Pull-out trash and recycling", "Appliance garage",
      "Blind-corner cabinet storage", "Spice drawer insert", "Tray divider cabinet", "Toe-kick drawer",
      "Kitchen backsplash", "Range hood cover", "Dishwasher end panel", "Refrigerator surround",
      "Butcher-block countertop", "Coffee station", "Breakfast nook | banquette seating",
      "Three-section storage banquette | lift-top bench, storage booth", "Pass-through bar counter",
      "Dining table extension leaves", "Wet bar cabinetry",
    ],
  },
  {
    name: "Bath & laundry",
    measure: "Measure finished clearances and mark every pipe, drain, vent and access panel. Record fixture and appliance installation requirements and which areas get wet.",
    ideas: [
      "Bathroom vanity", "Floating vanity", "Recessed medicine cabinet", "Mirror frame",
      "Over-toilet storage", "Bathroom linen tower", "Tile shower niche", "Shower bench",
      "Curbless shower", "Tub surround", "Bathtub access panel", "Bathroom floor tile",
      "Laundry cabinet wall | washer dryer shelves, laundry nook", "Washer and dryer pedestal",
      "Washer and dryer countertop | laundry folding counter", "Stacked laundry enclosure",
      "Fold-down drying rack", "Hampers in pull-out cabinet", "Utility sink cabinet", "Laundry sorting station",
      "Ironing board cabinet", "Shower glass screen",
    ],
  },
  {
    name: "Furniture & small builds",
    measure: "Record outside size, intended load, legroom or body fit, and access for assembly. Note hardware geometry and how the piece will be kept stable during use.",
    ideas: [
      "Wall-to-wall desk | home office built-in", "Standing desk top", "Fold-down desk", "Corner desk",
      "Dining table", "Coffee table", "Console table", "Nightstand", "Sideboard",
      "Window plant stand", "Platform bed", "Storage bed", "Headboard", "Wall bed | Murphy bed",
      "Daybed", "Bunk bed", "Entryway shoe bench", "Storage ottoman", "Sofa arm tray",
      "Kids' step stool", "Plant display ladder", "Cat climbing shelves | cat wall",
      "Dog crate cabinet", "Pet feeding station", "Rolling craft cart", "Radiator cover",
    ],
  },
  {
    name: "Garage, shop & utility",
    measure: "Measure items in their actual storage orientation and map doors, vehicles, tracks and service access. Record expected loads and available wall or ceiling attachment points.",
    ideas: [
      "Garage bin shelving | tote rack, storage bins, garage shelves", "Garage overhead storage",
      "Garage wall cabinets", "Workbench", "Mobile assembly table", "Miter saw station", "Table saw outfeed table",
      "Folding workbench", "French cleat tool wall", "Pegboard tool wall", "Lumber storage rack",
      "Sheet-goods cart", "Cordless tool charging station", "Dust collector enclosure",
      "Wheeled tool cabinet", "Garage bike rack", "Ski and snowboard rack",
      "Yard tool rack", "Mudroom boot drying shelf", "Mechanical equipment access enclosure",
      "Garage floor coating", "EV charging station location",
    ],
  },
  {
    name: "Floors, stairs & access",
    measure: "Record floor build-up, level changes, headroom, obstructions and how people move through the space. Identify framing, material transitions and which parts support loads.",
    ideas: [
      "Subfloor repair", "Floor joist layout", "Hardwood floor layout", "Luxury vinyl plank flooring",
      "Tile floor layout", "Herringbone flooring", "Floor transition strip", "Stair tread overlay",
      "Stair skirt board", "Stair runner", "Interior staircase", "Stair handrail",
      "Stair guard and balusters", "Landing rebuild", "Attic pull-down stairs", "Entry ramp | accessibility ramp",
      "Threshold ramp", "Grab bar backing layout", "Basement stair enclosure",
    ],
  },
  {
    name: "Porch, deck & exterior",
    measure: "Survey finished levels, building edges, property boundaries, drainage and existing structure. Identify what attaches to the house and where loads reach the ground.",
    ideas: [
      "Freestanding deck", "Ledger-attached deck", "Deck stair layout", "Deck stair landing",
      "Deck guard layout", "Privacy screen for a deck", "Pergola", "Covered porch", "Screened porch",
      "Porch swing support", "Exterior entry steps", "Covered entry awning", "Balcony planter enclosure",
      "Siding repair", "Rainscreen cladding", "Exterior window trim", "House number sign",
      "Outdoor kitchen cabinetry", "Outdoor bar", "Outdoor storage bench",
      "Fence", "Garden gate", "Horizontal slat fence", "Trash bin enclosure",
    ],
  },
  {
    name: "Garden, patio & outbuildings",
    measure: "Measure the footprint, slopes, sun and water access. Record ground contact, drainage, access for delivery, and distances to structures and property lines.",
    ideas: [
      "Raised garden bed", "Wicking planter", "Flower box", "Vertical herb garden", "Garden trellis",
      "Privacy planter", "Potting bench", "Lean-to greenhouse", "Gabled greenhouse",
      "Cold frame", "Chicken coop | henhouse, backyard hens", "Chicken run",
      "Garden shed", "Bike shed", "Firewood shelter", "Detached backyard office | garden studio",
      "Backyard sauna", "Playhouse", "Sandbox", "Compost bin",
      "Paver patio", "Gravel path", "Flagstone walkway", "Retaining wall", "Fire pit seating area",
      "Outdoor shower enclosure", "Rain barrel stand", "Raised pond", "Outdoor catio",
    ],
  },
  {
    name: "Mechanical, electrical & plumbing",
    measure: "Mark existing equipment, service points, routes, access and conflicts. Record equipment labels and what must stay accessible. Confirm the proposed work with the appropriate trade.",
    ideas: [
      "Room electrical rough-in | outlet and switch layout, wiring",
      "Room plumbing rough-in | supply, waste, drain waste vent, DWV", "Room HVAC rough-in | air supply and return, ducts",
      "Kitchen task lighting", "Recessed lighting layout", "Bath exhaust fan route",
      "Dryer duct route", "Kitchen hood duct route", "Mini-split equipment locations",
      "Thermostat relocation", "Sink drain layout | P-trap", "Water shutoff access",
      "Hose bib location", "Sump pump discharge route", "Utility chase layout",
      "Low-voltage cable pathway", "Outdoor landscape lighting layout", "Rainwater collection layout",
    ],
  },
  {
    name: "Room conversions & repairs",
    measure: "Record existing conditions, desired use, and what stays or changes on a measured sketch. List structure, moisture, utilities, and access items that need investigation before demolition.",
    ideas: [
      "Load-bearing opening enlargement | beam replacement, widen a doorway", "Kitchen remodel",
      "Bathroom remodel", "Basement finish", "Attic-to-room conversion", "Garage-to-room conversion",
      "Laundry closet conversion", "Guest room to home office", "Guest room to library",
      "Closet to office nook | cloffice", "Carport conversion", "Detached accessory dwelling unit | ADU, backyard cottage",
      "Small home addition", "Exterior door relocation", "Water-damaged wall repair",
      "Basement moisture investigation", "Attic air sealing", "Mudroom addition",
      "Accessible bathroom retrofit", "Whole-room workshop layout",
    ],
  },
];

const examples: Record<string, BuildFixtureId> = {
  "Freestanding adjustable shelves": "shelves",
  "Closet insert": "closet-insert",
  "Three-section storage banquette": "storage-banquette",
  "Gabled greenhouse": "greenhouse",
  "Backyard sauna": "sauna",
};

const workshopPrompts: Record<string, string> = {
  "Garage bin shelving": "Build garage shelving for 4 storage bins. Shelf width 48 in, shelf height 60 in.",
  "Workbench": "Build a workbench 48 inches wide, 24 inches deep and 36 inches high.",
  "Chicken coop": "Build a chicken coop for 6 hens.",
  "Framed partition wall": "Build a wall 8 ft wide and 6 ft tall, 16 inches on center.",
  "Kitchen base cabinet": "Plan a cabinet grid.",
};

const projectTools = {
  floor: "Open floor and foundation planner",
  stairs: "Open deck stair planner",
  landing: "Open stair landing planner",
  guard: "Open deck guard planner",
  paint: "Open painting planner",
  electrical: "Open rough-in workspace",
  plumbing: "Open plumbing rough-in planner",
  hvac: "Open HVAC layout planner",
  adu: "Open a separate ADU starter",
} as const;

export type ProjectIdeaTool = keyof typeof projectTools;
const toolsByTitle: Record<string, ProjectIdeaTool> = {
  "Floor joist layout": "floor",
  "Deck stair layout": "stairs",
  "Deck stair landing": "landing",
  "Deck guard layout": "guard",
  "Painted color-block wall": "paint",
  "Room electrical rough-in": "electrical",
  "Room plumbing rough-in": "plumbing",
  "Room HVAC rough-in": "hvac",
  "Detached accessory dwelling unit": "adu",
};

const siteQuestions: Record<string, string> = {
  "Hidden bookshelf door": "Measure the opening, shelf depth and loaded weight. Mark which way it swings, the pivot offset and floor clearance. Identify how someone opens the door from both sides.",
  "Window seat with storage": "Measure the sill height, available seat depth, trim projection and where an opening lid would hit. Locate outlets, vents and access panels behind or under the seat.",
  "Mudroom bench with shoe storage": "Measure seat height and depth, the tallest boots, cubby widths, the nearby door swing and wall mounting points.",
  "Under-stair drawers": "Measure the slope at both ends, clear floor space for full extension and the largest item the drawer must hold. Identify the stringers and service routes.",
  "Load-bearing opening enlargement": "Record the current and desired openings and what the wall supports above and below. Record the existing header, bearing points and utilities for a structural review.",
  "Stacked laundry enclosure": "Find the appliance model numbers and measure the alcove and door swing. Record service clearances, shutoffs, ventilation and access to pull the units out.",
};

type IdeaSource = { title: string; url: string };

const sources: Record<string, readonly IdeaSource[]> = {
  "Doorway-to-archway conversion": [
    { title: "Doorway renovation shared on Reddit", url: "https://www.reddit.com/r/DIY/comments/1acl888/" },
    { title: "Jenna Sue Design’s arched doorway build", url: "https://www.jennasuedesign.com/how-to-build-an-arched-doorway-opening/" },
  ],
  "Arched wall niche": [{ title: "Decorative wall niches on Pinterest", url: "https://guide.pinterest.com/home-decor/decorative-wall-niche-ideas/" }],
  "Hidden bookshelf door": [{ title: "Hidden bookshelf door shared on Reddit", url: "https://www.reddit.com/r/DIY/comments/1afs5bf/" }],
  "Window seat with storage": [{ title: "Window seat built-ins shared on Reddit", url: "https://www.reddit.com/r/cabinetry/comments/1x04hk0/" }],
  "Mudroom bench with shoe storage": [
    { title: "Mudroom bench ideas on Pinterest", url: "https://guide.pinterest.com/diy-and-crafts/mudroom-bench-plans-free/" },
    { title: "DIY Huntress’s mudroom and home office makeover", url: "https://diyhuntress.com/diy-mudroom-home-office-makeover/" },
  ],
  "Laundry cabinet wall": [{ title: "Laundry nook makeover shared on Reddit", url: "https://www.reddit.com/r/interiordecorating/comments/1m6v9yv/" }],
  "Stacked laundry enclosure": [{ title: "Stacked laundry enclosures on Pinterest", url: "https://guide.pinterest.com/home-decor/stackable-washer-and-dryer-cabinet/" }],
  "Guest room to library": [{ title: "Playroom to home library shared on Reddit", url: "https://www.reddit.com/r/DIY/comments/1d75rki/" }],
};

type IdeaStart =
  | { kind: "example"; id: BuildFixtureId }
  | { kind: "workshop"; prompt: string }
  | { kind: "tool"; id: ProjectIdeaTool; label: string }
  | { kind: "arch" }
  | { kind: "brief" };

export type ProjectIdea = {
  title: string;
  category: string;
  aliases: string;
  measure: string;
  sources: readonly IdeaSource[];
  start: IdeaStart;
  improvement?: ProjectImprovement;
};

const archTitle = "Doorway-to-archway conversion";

export const ideaCategories = groups.map(({ name }) => name);
export const projectIdeas: ProjectIdea[] = groups.flatMap(({ name, measure, ideas }) =>
  ideas.map((entry) => {
    const [title, aliases = ""] = entry.split(" | ");
    const example = examples[title], prompt = workshopPrompts[title], tool = toolsByTitle[title];
    const start: IdeaStart = title === archTitle ? { kind: "arch" }
      : example ? { kind: "example", id: example }
      : prompt ? { kind: "workshop", prompt }
      : tool ? { kind: "tool", id: tool, label: projectTools[tool] }
      : { kind: "brief" };
    return { title, category: name, aliases, measure: siteQuestions[title] ?? measure, sources: sources[title] ?? [], start, improvement: projectImprovements[title] };
  }),
);

export const ideaStartLabels: Record<IdeaStart["kind"], string> = {
  arch: "Measured layout",
  example: "Editable example",
  workshop: "Workshop starter",
  tool: "Project tool",
  brief: "Planning brief",
};

function searchWords(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

const searchFillers = new Set(["a", "an", "the", "to", "into", "with", "for", "how", "do", "i", "want", "turn", "make", "build"]);

export function searchProjectIdeas(query: string, category = "", goal?: ImprovementGoal) {
  const words = searchWords(query).filter((word) => !searchFillers.has(word));
  const matches = projectIdeas.filter((idea) => {
    if ((category && idea.category !== category) || (goal && idea.improvement?.goal !== goal)) return false;
    const text = searchWords(`${idea.title} ${idea.aliases} ${idea.category} ${idea.improvement?.benefit ?? ""}`).join(" ");
    return words.every((word) => text.includes(word));
  });
  if (!words.length && !category)
    matches.sort((a, b) => Number(!!b.improvement) - Number(!!a.improvement));
  return matches;
}

export function projectIdeaStarter(idea: ProjectIdea, target?: number) {
  if (idea.start.kind !== "workshop") return undefined;
  if (idea.title === "Garage bin shelving" && target !== undefined) {
    return shelfBinsSchema.shape.count.safeParse(target).success
      ? idea.start.prompt.replace("4 storage bins", `${target} storage bins`) : undefined;
  }
  return idea.start.prompt;
}

export function projectIdeaBrief(idea: ProjectIdea, layout?: string, comparison?: string) {
  return [idea.title, idea.improvement?.benefit, layout, comparison,
    idea.improvement && `How to check the improvement\n${idea.improvement.check}`,
    `Site notes to collect\n${idea.measure}`,
    ...idea.sources.map(({ title, url }) => `${title}\n${url}`),
  ].filter(Boolean).join("\n\n");
}

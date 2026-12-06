"""Reviewed Chicology model families and their retailer-published size deductions."""

from dataclasses import dataclass
from decimal import Decimal
import re

from home_depot_catalog_match import has_slug_term


LIGHT_FILTERING = "Light-filtering cellular shades"
BLACKOUT = "Blackout cellular shades"
DAY_NIGHT = "Day and night cellular shades"
ROMAN = "Natural woven bamboo Roman shades"
FAUX_WOOD = "2 in. Chicology faux wood blinds"
FAUX_WOOD_WIDE = "2.5 in. Chicology faux wood blinds"
ROLLER = "Vinyl blackout roller shades"
ZEBRA = "Dual-layer zebra roller shades"
MEASUREMENT = r"\d{1,3}(?:-\d{1,3})?"
LISTING_SIZE = re.compile(
    rf"(?<!\d)-(?P<width>{MEASUREMENT})(?:-in-w)?-x-(?P<length>{MEASUREMENT})-?in-l-(?P<model>.+)$"
)
POST_DIMENSION_COLOR = re.compile(r"^(?:brown|grey|gray|umber|white)-(?=cfw-)")
DIMENSION_CODE = {
    "X": re.compile(rf"(?P<code>.+?)-(?P<width>{MEASUREMENT})x(?P<length>{MEASUREMENT})$"),
    "-": re.compile(rf"(?P<code>.+?)-(?P<width>{MEASUREMENT})-(?P<length>{MEASUREMENT})$"),
    "": re.compile(r"(?P<code>.+)-(?P<width>\d{2})(?P<length>\d{2})$"),
}
QUARTER = Decimal("0.25")
THREE_EIGHTHS = Decimal("0.375")
HALF = Decimal("0.5")


@dataclass(frozen=True)
class Series:
    prefix: str
    family: str
    reference: str
    deduction: Decimal = QUARTER
    separator: str = "X"
    top_down: bool = False
    depth: str = ""
    material: str = "Polyester"


SERIES = (
    Series(r"p2-ccs-[a-z]{2}-lf", LIGHT_FILTERING, "339676628", THREE_EIGHTHS),
    Series(r"p2-ccs-[a-z]{2}-bo", BLACKOUT, "339705487", THREE_EIGHTHS),
    Series(r"p2-ccstdbu-[a-z]{2}-lf", LIGHT_FILTERING, "340358119", THREE_EIGHTHS, top_down=True),
    # The P2 blackout title and the opening type in its specification table disagree.
    Series(r"p2-ccstdbu-[a-z]{2}-bo", BLACKOUT, "340307757", THREE_EIGHTHS, top_down=True),
    Series(r"dcsp2-[a-z]{2}-lf", LIGHT_FILTERING, "344455996", THREE_EIGHTHS, depth="1"),
    Series(r"ccsht-im-lf-[a-z]{2,3}", LIGHT_FILTERING, "325702961", depth="1.5"),
    Series(r"ccsht-im-bo-[a-z]{2,3}", BLACKOUT, "321637556", depth="1.5"),
    Series(r"cstdph-im-bo-[a-z]{2,3}", BLACKOUT, "323366467", top_down=True),
    Series(r"csdnnht-im-[a-z]{2,3}", DAY_NIGHT, "324074543"),
    Series(r"csdnnph-im-msf", DAY_NIGHT, "323162570"),
    Series(r"cb-(?:mbc|mdg|ml|mp|mpe|msf)", BLACKOUT, "320685829"),
    Series(r"cl-msf", LIGHT_FILTERING, "320720096"),
    Series(r"cslf-(?:mdg|ml|mp|mpe)-im", LIGHT_FILTERING, "320920174"),
    Series(r"ccsmm-i", LIGHT_FILTERING, "307395003", separator="-"),
    Series(r"ccsmc-i", LIGHT_FILTERING, "336918381", separator="-"),
    Series(r"ccsmf-i", LIGHT_FILTERING, "336918071", separator="-"),
    Series(r"ccsmo-i", LIGHT_FILTERING, "307444878", separator="-"),
    Series(r"ccsmp-i", LIGHT_FILTERING, "307442544", separator="-"),
    Series(r"ccsem-i", BLACKOUT, "336915994", separator="-"),
    Series(r"ct-lo-i", LIGHT_FILTERING, "307495936", separator="-"),
    Series(r"cfw-bw", FAUX_WOOD, "318663784", HALF, material="PVC"),
    Series(r"cfw-bw", FAUX_WOOD, "331419096", HALF, separator="", material="PVC"),
    Series(r"cfw-wp2", FAUX_WOOD, "324771330", HALF, material="PVC"),
    Series(r"cfw-2-ws-[a-z]{1,2}", FAUX_WOOD, "332222426", HALF, material="Faux wood"),
    Series(r"cfw-2-5-ws-[a-z]{1,2}", FAUX_WOOD_WIDE, "340334325", HALF, material="Faux wood"),
    Series(r"pfw-w", FAUX_WOOD, "336409662", HALF, separator="", material="Faux wood"),
    Series(r"pfw-w", FAUX_WOOD, "336933488", HALF, material="Faux wood"),
    Series(r"rs-ws-v-[a-z]{1,2}", ROLLER, "327390615", HALF, material="Vinyl"),
    Series(r"rs-ws-s-[a-z]{1,2}", ROLLER, "327394607", HALF, material="Vinyl"),
    Series(r"czsp2-lf-[a-z]{1,3}", ZEBRA, "323765600", HALF),
    Series(r"czsp2-im-bo-[a-z]{1,3}", ZEBRA, "324157582"),
    Series(r"brsp2-mw", ROMAN, "338411102", Decimal(0), material="Bamboo"),
    Series(r"brsp2-mn", ROMAN, "338411293", Decimal(0), material="Bamboo"),
    Series(r"brsp2-ms", ROMAN, "338411019", Decimal(0), material="Bamboo"),
    Series(r"brsp2-mg", ROMAN, "338410927", Decimal(0), material="Bamboo"),
)
RULES = [(re.compile(series.prefix), series) for series in SERIES]


def to_inches(value):
    return Decimal(value.replace("-", "."))


def series_matches_title(series, title, code):
    if has_slug_term(title, ["kit", "sample", "replacement", "swatch", "bundle"]):
        return False
    if (not has_slug_term(title, ["cordless"]) and series.reference != "323366467"
            and code != "p2-ccs-sd-bo"):
        return False
    if series.family in {FAUX_WOOD, FAUX_WOOD_WIDE}:
        slats = "2-in-slats" if series.family == FAUX_WOOD else "2-5-in-slats"
        return has_slug_term(title, ["faux-wood"]) and has_slug_term(title, [slats])
    if series.family == ROMAN:
        return title.startswith("chicology-light-filtering-bottom-up-") and title.endswith("-bamboo-window-shade")
    if series.family == ROLLER:
        return has_slug_term(title, ["blackout"]) and has_slug_term(title, ["vinyl-roller-shade"])
    if series.family == ZEBRA:
        modes = ["light-filtering"] if series.reference == "323765600" else ["blackout", "room-darkening"]
        return has_slug_term(title, modes) and has_slug_term(title, ["dual-layer"]) and has_slug_term(title, ["zebra-roller"])
    if not has_slug_term(title, ["cellular-shade", "cellular-shades"]):
        return False
    if series.top_down != has_slug_term(title, ["top-down-bottom-up"]):
        return False
    light_control = {
        LIGHT_FILTERING: ["light-filtering"], BLACKOUT: ["blackout"], DAY_NIGHT: ["day-n-night", "day-and-night"],
    }
    return has_slug_term(title, light_control[series.family])


def series_facts(series, title):
    details = {"Material": series.material}
    dimensions = {}
    if series.depth:
        dimensions["Minimum inside mount depth"] = f"{series.depth} in."
        dimensions["Listed flush mount depth"] = "2 in."
    if series.reference == "344455996":
        dimensions["Cell size"] = "0.375 in."
        details["Cell construction"] = "Double cell"
    if series.family == ROMAN:
        details["Light control"] = "Light filtering"
    if series.family in {FAUX_WOOD, FAUX_WOOD_WIDE}:
        dimensions["Slat width"] = "2 in." if series.family == FAUX_WOOD else "2.5 in."
        if has_slug_term(title, ["blackout"]):
            details["Light control"] = "Blackout"
        elif has_slug_term(title, ["room-darkening", "darkening"]):
            details["Light control"] = "Room darkening"
    if series.family == ROLLER:
        details["Light control"] = "Blackout"
    if series.family == ZEBRA:
        details["Light control"] = ("Light filtering" if has_slug_term(title, ["light-filtering"])
                                    else "Blackout" if has_slug_term(title, ["blackout"]) else "Room darkening")
    if series.reference == "340307757":
        details["Retailer title opening direction"] = "Top down and bottom up"
        details["Series specification table opening direction"] = "Bottom up"
    if series.reference == "307495936":
        details["Series specification table opening direction"] = "Top down and bottom up"
    return {"Details": details, "Dimensions": dimensions}


def reviewed_chicology_series(slug):
    """Return the matched family and facts, False for ambiguous variants, or None outside its scope."""
    match = LISTING_SIZE.search(slug)
    if not match:
        return None
    title = slug[:match.start()]
    width, length = to_inches(match["width"]), to_inches(match["length"])
    candidate = POST_DIMENSION_COLOR.sub("", match["model"])
    for separator, expressions in DIMENSION_CODE.items():
        model = expressions.fullmatch(candidate)
        if not model:
            continue
        for pattern, series in RULES:
            if separator != series.separator or not pattern.fullmatch(model["code"]):
                continue
            code_width, code_length = to_inches(model["width"]), to_inches(model["length"])
            if (width != code_width or length != code_length
                    or (series.family == ROMAN and length not in {36, 48})
                    or not series_matches_title(series, title, model["code"])):
                # A differently titled Roman family uses the same prefix with a separate deduction.
                if series.family == ROMAN and title.startswith("chicology-natural-woven-"):
                    return None
                return False
            measure = model["width"].replace("-", ".") + separator + model["length"].replace("-", ".")
            code = model["code"].upper().replace("CFW-2-5-", "CFW-2.5-")
            selected = ("Chicology", f"{code}-{measure}", series.family, series.reference,
                        series.top_down and series.reference != "340307757", width, length, series.deduction)
            return selected, series_facts(series, title)
    return None

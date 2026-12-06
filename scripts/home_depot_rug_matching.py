"""Parse and corroborate published dimensions and colors for retail rug variants."""

from decimal import Decimal
import re

from home_depot_catalog_match import has_slug_term, slug_words


NUMBER = r"\d+(?:\.\d+)?"
AXIS = rf"(?:{NUMBER}'(?:\s*-?\s*{NUMBER}\"?)?|{NUMBER}\")"
VARIANT_SIZE = re.compile(
    rf'(?P<width>{AXIS})\s*[x×]\s*(?P<length>{AXIS})(?:\s*[-–]?\s*(?P<shape>Round|Square|Oval|Runner|Rectangle|Accent))?',
    re.I,
)
TITLE_AXIS = r"(?:\d+-ft(?:-\d+-in)?|\d+-in)"
TITLE_SIZE = re.compile(rf"(?:^|-)(?P<width>{TITLE_AXIS})-x-(?P<length>{TITLE_AXIS})(?=-|$)")
MODEL = re.compile(r"[A-Z0-9]+(?:-[A-Z0-9]+){1,4}")
BOUNDED_SHAPES = ("round", "square", "oval", "runner")


def imperial_axis(text):
    if "'" in text:
        feet, inches = text.split("'", 1)
        inches = Decimal(inches.strip().lstrip("-").strip().rstrip('"') or "0")
        if inches >= 12:
            return None
        value = Decimal(feet) * 12 + inches
    else:
        value = Decimal(text.rstrip('"'))
    return value if 0 < value <= 480 else None


def published_size(text):
    normalized = text.translate(str.maketrans({"′": "'", "’": "'", "″": '"', "“": '"', "”": '"'})).strip()
    match = VARIANT_SIZE.fullmatch(normalized)
    if match:
        width = imperial_axis(match["width"])
        length = imperial_axis(match["length"])
        shape = (match["shape"] or "").lower()
        if width and length and (shape not in {"round", "square"} or width == length):
            return width, length, shape


def title_size(title, nominal_tolerance=6):
    matches = list(TITLE_SIZE.finditer(title))
    if len(matches) != 1:
        return
    match = matches[0]
    if re.search(r"\d+-$", title[:match.start()]):
        return
    axes = []
    for axis in match.groups():
        parts = axis.split("-")
        value = int(parts[0]) * (12 if parts[1] == "ft" else 1)
        if len(parts) == 4:
            value += int(parts[2])
        axes.append((value, nominal_tolerance if len(parts) == 2 and parts[1] == "ft" else 0))
    return tuple(axes)


def compatible_dimensions(title_dimensions, width, length):
    for given in ((width, length), (length, width)):
        if all(abs(published - titled) <= tolerance
               for published, (titled, tolerance) in zip(given, title_dimensions)):
            return True
    return False


def color_words(value):
    aliases = {"grey": "gray", "multicolor": "multi", "multicolored": "multi"}
    return {aliases.get(word, word) for word in slug_words(value).split("-")
            if word and word not in {"and", "multi", "color"}}


def compatible_color(title, color):
    words = color_words(color)
    return words.issubset(color_words(title)) if words else has_slug_term(title, ["multi", "multicolor"])


def ink(value):
    return f"{value.normalize():f} in."

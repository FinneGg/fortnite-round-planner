import io
import re
import urllib.request
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
MAP_PATH = ROOT / "assets" / "map.png"
TILE_PATTERN = re.compile(r"/maps/([^/]+)/(\d+)/(\d+)/(\d+)\.webp")
HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": "https://fortnite.gg/",
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/150.0.0.0 Safari/537.36"
    ),
}


def fetch(url):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def current_tiles():
    html = fetch("https://fortnite.gg/").decode("utf-8", errors="replace")
    groups = {}
    for version, zoom, x, y in TILE_PATTERN.findall(html):
        groups.setdefault((version, zoom), set()).add((int(x), int(y)))

    if not groups:
        raise RuntimeError("Fortnite.GG did not expose any map tile URLs.")

    (version, zoom), coordinates = max(groups.items(), key=lambda item: len(item[1]))
    if len(groups) > 1 and len(coordinates) == max(map(len, groups.values())):
        equally_large = sum(len(items) == len(coordinates) for items in groups.values())
        if equally_large > 1:
            raise RuntimeError("Fortnite.GG exposed multiple equally sized map tile sets.")

    min_x = min(x for x, _ in coordinates)
    min_y = min(y for _, y in coordinates)
    max_x = max(x for x, _ in coordinates)
    max_y = max(y for _, y in coordinates)
    expected = {
        (x, y)
        for x in range(min_x, max_x + 1)
        for y in range(min_y, max_y + 1)
    }
    if coordinates != expected:
        raise RuntimeError("Fortnite.GG map tile set is incomplete.")

    return version, zoom, coordinates, min_x, min_y, max_x, max_y


def build_map():
    version, zoom, coordinates, min_x, min_y, max_x, max_y = current_tiles()
    canvas = None
    tile_size = None

    for x, y in sorted(coordinates):
        url = f"https://fortnite.gg/maps/{version}/{zoom}/{x}/{y}.webp"
        with Image.open(io.BytesIO(fetch(url))) as tile_image:
            tile = tile_image.convert("RGBA")

        if tile_size is None:
            tile_size = tile.size
            width = (max_x - min_x + 1) * tile_size[0]
            height = (max_y - min_y + 1) * tile_size[1]
            canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        elif tile.size != tile_size:
            raise RuntimeError(f"Unexpected tile dimensions at {url}: {tile.size}")

        canvas.paste(tile, ((x - min_x) * tile_size[0], (y - min_y) * tile_size[1]))

    temporary_path = MAP_PATH.with_suffix(".png.tmp")
    canvas.save(temporary_path, format="PNG", optimize=True)
    temporary_path.replace(MAP_PATH)
    print(f"Updated {MAP_PATH} from Fortnite.GG map {version} ({canvas.width}x{canvas.height}).")


if __name__ == "__main__":
    build_map()

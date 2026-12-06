import io
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from scripts import update_fortnite_map


def make_tile(color):
    buffer = io.BytesIO()
    Image.new("RGBA", (2, 2), color).save(buffer, format="WEBP", lossless=True)
    return buffer.getvalue()


class FortniteMapUpdateTests(unittest.TestCase):
    def test_build_map_stitches_current_tiles_in_coordinate_order(self):
        colors = {
            (0, 0): (255, 0, 0, 255),
            (0, 1): (0, 255, 0, 255),
            (1, 0): (0, 0, 255, 255),
            (1, 1): (255, 255, 0, 255),
        }
        html = "".join(
            f"/maps/current/3/{x}/{y}.webp"
            for x, y in colors
        ).encode()

        def fake_fetch(url):
            if url == "https://fortnite.gg/":
                return html
            match = re.search(r"/maps/current/3/(\d+)/(\d+)\.webp$", url)
            return make_tile(colors[(int(match.group(1)), int(match.group(2)))])

        with tempfile.TemporaryDirectory() as directory:
            map_path = Path(directory) / "map.png"
            with patch.object(update_fortnite_map, "MAP_PATH", map_path):
                with patch.object(update_fortnite_map, "fetch", side_effect=fake_fetch):
                    update_fortnite_map.build_map()

            with Image.open(map_path) as result:
                self.assertEqual(result.size, (4, 4))
                self.assertEqual(result.getpixel((0, 0)), colors[(0, 0)])
                self.assertEqual(result.getpixel((0, 2)), colors[(0, 1)])
                self.assertEqual(result.getpixel((2, 0)), colors[(1, 0)])
                self.assertEqual(result.getpixel((2, 2)), colors[(1, 1)])

    def test_incomplete_tile_set_is_rejected(self):
        html = (
            b"/maps/current/3/0/0.webp"
            b"/maps/current/3/0/1.webp"
            b"/maps/current/3/1/0.webp"
        )
        with patch.object(update_fortnite_map, "fetch", return_value=html):
            with self.assertRaisesRegex(RuntimeError, "incomplete"):
                update_fortnite_map.current_tiles()


if __name__ == "__main__":
    unittest.main()

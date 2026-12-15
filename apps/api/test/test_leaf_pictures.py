"""Card pairs keep the outermost edges at native resolution."""
from pathlib import Path
import runpy
import unittest


card_crop = runpy.run_path(str(Path(__file__).parents[1] / "scripts/leaf-pictures.py"))["card_crop"]


class CardPictures(unittest.TestCase):
    def test_a_shifted_card_and_its_last_row_fit_the_same_crop(self):
        def bounds(x, y, w, h):
            return dict(left=x, top=y, right=x + w, bottom=y + h)

        left = bounds(12.75, 120, 276, 390)
        right = bounds(45, 98.25, 300.25, 451)
        end = bounds(45, 98.25, 300, 461.5)
        pair = [dict(before=left, end=left), dict(before=right, end=end)]
        width, height, x, y = card_crop(pair, (720, 1600), 2)
        self.assertEqual((x, y, x + width, y + height), (13, 184, 703, 1132))

    def test_the_frame_stops_at_the_window_edges(self):
        edge = dict(left=0, top=0, right=1440, bottom=900)
        self.assertEqual(card_crop([dict(before=edge, end=edge)], (1440, 900), 1), (1440, 900, 0, 0))

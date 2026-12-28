import unittest

from model import add8, all_finish, amat, branch_cpi, mesh_cycles, normalized_time, pipeline_cycles, roofline


class ReviewModels(unittest.TestCase):
    def test_serial_and_latency_bounds(self):
        self.assertAlmostEqual(normalized_time(.25, 2, .125), 1)
        self.assertAlmostEqual(amat(1, .1, 10, 0, 1000), 2)
        self.assertAlmostEqual(branch_cpi(1, .3, 0, 10), 1)
        self.assertEqual(roofline(800, 100, 9), 800)
        self.assertEqual(all_finish([]), 1)

    def test_serialization_and_pipeline(self):
        self.assertEqual(pipeline_cycles(0, 5, []), 0)
        self.assertEqual(pipeline_cycles(10, 5, []), 14)
        self.assertEqual(mesh_cycles(0, 3), 4)

    def test_all_byte_pairs_against_widened_oracle(self):
        def signed(n):
            return n if n < 128 else n - 256

        for a in range(256):
            for b in range(256):
                exact = a + b
                self.assertEqual(add8(a,b), (exact % 256, exact // 256,
                                            int(not -128 <= signed(a) + signed(b) <= 127)))

    def test_invalid_byte(self):
        with self.assertRaises(ValueError):
            add8(256, 1)


if __name__ == "__main__":
    unittest.main()

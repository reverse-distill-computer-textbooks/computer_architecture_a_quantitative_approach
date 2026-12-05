"""Pure calculations for the reader's worked examples, not measurements."""
from math import prod


def normalized_time(hot, gain, extra=0.0):
    return (1.0 - hot) + hot / gain + extra


def amat(l1_hits, l1_miss, l2_probe, l2_local_miss, memory):
    return l1_hits + l1_miss * (l2_probe + l2_local_miss * memory)


def branch_cpi(base, branches, miss, penalty):
    return base + branches * miss * penalty


def roofline(peak, bandwidth, intensity):
    return min(peak, bandwidth * intensity)


def all_finish(probabilities):
    return prod(probabilities)


def pipeline_cycles(instructions, depth, penalties):
    return (instructions + depth - 1 + sum(penalties)) if instructions else 0


def mesh_cycles(hops, flits):
    return 2 * (hops + 1) + flits - 1


def add8(a, b):
    if not (0 <= a <= 255 and 0 <= b <= 255):
        raise ValueError("expected two unsigned byte patterns")
    total = a + b
    result = total & 255
    return result, total >> 8, int(bool((a ^ result) & (b ^ result) & 128))


def main():
    print(f"ch01 speedup {1 / normalized_time(.40, 4, .05):.3f}")
    print(f"ch02 AMAT {amat(1, .05, 12, .20, 100):.3f}")
    base = branch_cpi(1, .2, .1, 12)
    candidate = branch_cpi(1, .2, .05, 12)
    print(f"ch03 CPI {base:.3f} {candidate:.3f} speedup {base / candidate:.3f}")
    print(f"ch04 GFLOP/s {roofline(800, 100, 3)}")
    speedup = 1 / normalized_time(.90, 8, .025)
    print(f"ch05 speedup {speedup:.3f} efficiency {100 * speedup / 8:.3f}%")
    print(f"ch06 on-time {100 * all_finish([.99] * 20):.3f}%")
    print(f"ch07 speedup {1 / normalized_time(.8, 20, .12):.3f}")
    print(f"appA code bytes {20 * 4} {30 * 2}")
    cycles = pipeline_cycles(40, 5, [5, 4])
    print(f"appC cycles {cycles} CPI {cycles / 40:.3f}")
    print(f"appD usable TB {(5 - 1) * 2}")
    print(f"appF mesh cycles {mesh_cycles(3, 8)} {mesh_cycles(4, 8)}")
    print(f"appH IPC {22 / 8:.3f} utilization {100 * 22 / (4 * 8):.3f}%")
    out, carry, overflow = add8(127, 1)
    print(f"appJ sum {out:02x} carry {carry} overflow {overflow}")


if __name__ == "__main__":
    main()

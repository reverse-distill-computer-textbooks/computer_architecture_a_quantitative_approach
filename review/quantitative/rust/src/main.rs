fn normalized_time(hot: f64, gain: f64, extra: f64) -> f64 {
    (1.0 - hot) + hot / gain + extra
}
fn amat(l1_hit: f64, l1_miss: f64, l2_probe: f64, l2_local_miss: f64, memory: f64) -> f64 {
    l1_hit + l1_miss * (l2_probe + l2_local_miss * memory)
}
fn branch_cpi(base: f64, branches: f64, miss: f64, penalty: f64) -> f64 {
    base + branches * miss * penalty
}
fn roofline(peak: u64, bandwidth: u64, intensity: u64) -> u64 {
    peak.min(bandwidth * intensity)
}
fn all_finish(probs: &[f64]) -> f64 {
    probs.iter().product()
}
fn pipeline_cycles(n: u64, depth: u64, penalties: &[u64]) -> u64 {
    if n == 0 {
        return 0;
    }
    n + depth - 1 + penalties.iter().sum::<u64>()
}
fn mesh_cycles(hops: u64, flits: u64) -> u64 {
    2 * (hops + 1) + flits - 1
}
fn add8(a: u8, b: u8) -> (u8, u8, u8) {
    let (result, carry) = a.overflowing_add(b);
    let overflow = (a ^ result) & (b ^ result) & 128 != 0;
    (result, carry as u8, overflow as u8)
}
fn main() {
    println!("ch01 speedup {:.3}", 1.0 / normalized_time(0.4, 4.0, 0.05));
    println!("ch02 AMAT {:.3}", amat(1.0, 0.05, 12.0, 0.20, 100.0));
    let base = branch_cpi(1.0, 0.2, 0.1, 12.0);
    let candidate = branch_cpi(1.0, 0.2, 0.05, 12.0);
    println!(
        "ch03 CPI {base:.3} {candidate:.3} speedup {:.3}",
        base / candidate
    );
    println!("ch04 GFLOP/s {}", roofline(800, 100, 3));
    let speedup = 1.0 / normalized_time(0.90, 8.0, 0.025);
    println!(
        "ch05 speedup {speedup:.3} efficiency {:.3}%",
        100.0 * speedup / 8.0
    );
    println!("ch06 on-time {:.3}%", 100.0 * all_finish(&[0.99; 20]));
    println!("ch07 speedup {:.3}", 1.0 / normalized_time(0.8, 20.0, 0.12));
    println!("appA code bytes {} {}", 20 * 4, 30 * 2);
    let cycles = pipeline_cycles(40, 5, &[5, 4]);
    println!("appC cycles {cycles} CPI {:.3}", cycles as f64 / 40.0);
    println!("appD usable TB {}", (5 - 1) * 2);
    println!(
        "appF mesh cycles {} {}",
        mesh_cycles(3, 8),
        mesh_cycles(4, 8)
    );
    println!(
        "appH IPC {:.3} utilization {:.3}%",
        22.0 / 8.0,
        100.0 * 22.0 / (4.0 * 8.0)
    );
    let (r, c, o) = add8(127, 1);
    println!("appJ sum {r:02x} carry {c} overflow {o}");
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distinct_latency_models() {
        assert!((normalized_time(0.25, 2.0, 0.125) - 1.0).abs() < 1e-12);
        assert!((amat(1.0, 0.1, 10.0, 0.0, 1000.0) - 2.0).abs() < 1e-12);
        assert!((branch_cpi(1.0, 0.3, 0.0, 10.0) - 1.0).abs() < 1e-12);
        assert_eq!(roofline(800, 100, 9), 800);
        assert_eq!(all_finish(&[]), 1.0);
    }
    #[test]
    fn pipeline_and_serialization() {
        assert_eq!(pipeline_cycles(0, 5, &[]), 0);
        assert_eq!(pipeline_cycles(10, 5, &[]), 14);
        assert_eq!(mesh_cycles(0, 3), 4);
    }
    #[test]
    fn arithmetic_matches_widened_oracle() {
        for a in 0_u8..=255 {
            for b in 0_u8..=255 {
                let (r, c, o) = add8(a, b);
                let unsigned = a as u16 + b as u16;
                let signed = a as i8 as i16 + b as i8 as i16;
                assert_eq!(r, unsigned as u8);
                assert_eq!(c, (unsigned > 255) as u8);
                assert_eq!(o, (!(-128..=127).contains(&signed)) as u8);
            }
        }
    }
}

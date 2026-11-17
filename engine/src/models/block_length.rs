//! Automatic block length for the stationary bootstrap: Politis & White (2004) with the
//! correction of Patton, Politis & White (2009), D_SB = 2·ĝ(0)².
//!
//! This is a line-by-line port of `_single_optimal_block` in the Python `arch` package
//! (v9.0.0, `arch.bootstrap.base`), which implements the corrected estimator with tuning
//! constants from Andrew Patton's MATLAB code. The unit tests pin the port to values
//! computed by `arch` itself.

/// Used when the automatic estimate is not finite (for example a constant series).
/// TODO(iteration 2): show on the assumptions card when the fallback was used.
pub const FALLBACK_BLOCK_LENGTH: f64 = 12.0;

/// Below this variance a series is treated as constant (only rounding noise is left);
/// real monthly return series have variances around 1e-6..1e-2.
const MIN_VARIANCE: f64 = 1e-20;

/// Estimated optimal mean block length (months) for one series.
/// Returns `None` if the estimate is not finite.
// Indexed loops kept on purpose: they mirror arch's code line by line.
#[allow(clippy::needless_range_loop)]
pub fn stationary_block_length(x: &[f64]) -> Option<f64> {
    let n = x.len();
    let nf = n as f64;
    let mean = x.iter().sum::<f64>() / nf;
    let eps: Vec<f64> = x.iter().map(|v| v - mean).collect();
    let dot = |a: &[f64], b: &[f64]| a.iter().zip(b).map(|(p, q)| p * q).sum::<f64>();
    if dot(&eps, &eps) / nf < MIN_VARIANCE {
        return None;
    }

    let b_max = (3.0 * nf.sqrt()).min(nf / 3.0).ceil();
    let kn = 5usize.max(libm::log10(nf) as usize);
    let m_max = nf.sqrt().ceil() as usize + kn;
    let cv = 2.0 * (libm::log10(nf) / nf).sqrt();

    let mut acv = vec![0.0; m_max + 1];
    let mut abs_acorr = vec![0.0; m_max + 1];
    let mut opt_m: Option<usize> = None;
    for i in 0..=m_max {
        let v1 = dot(&eps[i + 1..], &eps[i + 1..]);
        let v2 = dot(&eps[..n - i - 1], &eps[..n - i - 1]);
        let cross = dot(&eps[i..], &eps[..n - i]);
        acv[i] = cross / nf;
        abs_acorr[i] = cross.abs() / (v1 * v2).sqrt();
        if i >= kn && opt_m.is_none() && abs_acorr[i - kn..i].iter().all(|&r| r < cv) {
            opt_m = Some(i - kn);
        }
    }
    let m = opt_m.map_or(m_max, |o| 2 * o.max(1)).min(m_max);

    let mut g = 0.0;
    let mut lr_acv = acv[0];
    for k in 1..=m {
        let ratio = k as f64 / m as f64;
        let lam = if ratio <= 0.5 { 1.0 } else { 2.0 * (1.0 - ratio) };
        g += 2.0 * lam * k as f64 * acv[k];
        lr_acv += 2.0 * lam * acv[k];
    }
    let d_sb = 2.0 * lr_acv * lr_acv;
    let b = libm::cbrt((2.0 * g * g) / d_sb) * libm::cbrt(nf);
    b.is_finite().then(|| b.min(b_max))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same deterministic AR(1) series the Python check used (64-bit LCG noise).
    fn series(n: usize, phi: f64) -> Vec<f64> {
        let mut s: u64 = 1;
        let mut prev = 0.0;
        (0..n)
            .map(|_| {
                s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                let e = (s >> 11) as f64 / 2f64.powi(53) - 0.5;
                prev = phi * prev + e;
                prev
            })
            .collect()
    }

    #[test]
    fn matches_arch_reference_values() {
        // From arch 9.0.0: optimal_block_length(series(n, phi))["stationary"].
        let cases = [
            (300, 0.5, 7.589884066981068),
            (600, 0.0, 2.801986844313361),
            (240, 0.8, 12.856676066875076),
            (1200, 0.3, 6.887423943181705),
        ];
        for (n, phi, expected) in cases {
            let got = stationary_block_length(&series(n, phi)).unwrap();
            assert!((got - expected).abs() < 1e-9 * expected, "n={n} phi={phi}: {got} vs {expected}");
        }
    }

    #[test]
    fn constant_series_has_no_estimate() {
        assert_eq!(stationary_block_length(&[0.01; 120]), None);
    }
}

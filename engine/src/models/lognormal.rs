//! Multivariate lognormal monthly returns (methodology §3.1):
//! x = m + diag(σ) · L · z with L the Cholesky factor of the correlation matrix and
//! z independent standard normals; the growth factor of asset k is exp(x_k).
//! Factoring the correlation (not the covariance) keeps zero volatilities valid (V1).
//!
//! Parameter uncertainty (methodology §3.6): with E = `meanEstimationMonths`, each path first
//! draws its own mean m + δ, δ = diag(σ)·L·z₀/√E ~ N(0, Σ/E), once, before its first month.
//! An antithetic pair uses +δ and −δ. Without E nothing extra is drawn, so the stream is unchanged.

use rand_core::Rng;
use rand_distr::{Distribution, StandardNormal};

use super::{AntitheticPairs, MonthlyReturns};
use crate::linalg::cholesky;
use crate::spec::MAX_ASSETS;

/// Growth factors of one path at zero shock: exp(m + δ − ln(1 + inflation)) per asset.
pub type PathCenter = [f64; MAX_ASSETS];

pub struct LognormalModel {
    k: usize,
    /// exp(m_k − ln(1 + inflation)): the growth factor at z = 0 with the estimated means.
    center: PathCenter,
    /// diag(σ) · L, row-major k × k, lower triangular.
    scale: Vec<f64>,
    /// 1/√E for parameter uncertainty; `None` = the means are taken as exact.
    mean_error_scale: Option<f64>,
}

impl LognormalModel {
    /// `log_deflator` = ln(1 + monthly inflation) for real returns, 0 for nominal.
    /// `mean_estimation_months` = E for parameter uncertainty, `None` for exact means.
    pub fn new(
        log_mean: &[f64],
        log_vol: &[f64],
        correlation: &[Vec<f64>],
        log_deflator: f64,
        mean_estimation_months: Option<f64>,
    ) -> Result<Self, String> {
        let k = log_mean.len();
        let l = cholesky(correlation)?;
        let mut center = [0.0; MAX_ASSETS];
        let mut scale = vec![0.0; k * k];
        for i in 0..k {
            center[i] = libm::exp(log_mean[i] - log_deflator);
            for j in 0..=i {
                scale[i * k + j] = log_vol[i] * l[i * k + j];
            }
        }
        let mean_error_scale = mean_estimation_months.map(|e| 1.0 / libm::sqrt(e));
        Ok(Self { k, center, scale, mean_error_scale })
    }

    /// One month of an antithetic pair at the estimated means (no parameter uncertainty):
    /// draws one shock and writes the growth factors for +z and −z.
    pub fn fill_pair<R: Rng + ?Sized>(&self, rng: &mut R, plus: &mut [f64], minus: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut shock);
        self.write_pair(&self.exact_centers(), &shock, plus, minus);
    }

    /// Both pair centers at the estimated means.
    pub(crate) fn exact_centers(&self) -> (PathCenter, PathCenter) {
        (self.center, self.center)
    }

    /// The centers of one antithetic pair: (m + δ, m − δ), or (m, m) without uncertainty.
    pub(crate) fn pair_centers<R: Rng + ?Sized>(&self, rng: &mut R) -> (PathCenter, PathCenter) {
        let Some(error_scale) = self.mean_error_scale else { return self.exact_centers() };
        let mut delta = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut delta);
        let (mut plus, mut minus) = (self.center, self.center);
        for i in 0..self.k {
            let e = libm::exp(delta[i] * error_scale);
            plus[i] *= e;
            minus[i] /= e;
        }
        (plus, minus)
    }

    /// Growth factors centers.0·e^{+shock} and centers.1·e^{−shock} (one exp per asset).
    pub(crate) fn write_pair(&self, centers: &(PathCenter, PathCenter), shock: &[f64; MAX_ASSETS], plus: &mut [f64], minus: &mut [f64]) {
        for i in 0..self.k {
            let e = libm::exp(shock[i]);
            plus[i] = centers.0[i] * e;
            minus[i] = centers.1[i] / e;
        }
    }

    /// Growth factors center·e^{shock}.
    pub(crate) fn write_growth(&self, center: &PathCenter, shock: &[f64; MAX_ASSETS], out: &mut [f64]) {
        for i in 0..self.k {
            out[i] = center[i] * libm::exp(shock[i]);
        }
    }

    pub(crate) fn assets(&self) -> usize {
        self.k
    }

    /// diag(σ) · L · z for fresh standard normals z.
    pub(crate) fn correlated_shock<R: Rng + ?Sized>(&self, rng: &mut R, shock: &mut [f64; MAX_ASSETS]) {
        let k = self.k;
        let mut z = [0.0; MAX_ASSETS];
        for zi in z.iter_mut().take(k) {
            *zi = StandardNormal.sample(rng);
        }
        for i in 0..k {
            let row = &self.scale[i * k..i * k + i + 1];
            shock[i] = row.iter().zip(&z).map(|(a, b)| a * b).sum();
        }
    }
}

impl MonthlyReturns for LognormalModel {
    type PathState = PathCenter;

    /// An independent path uses the + half of a pair's mean draw.
    fn start_path<R: Rng + ?Sized>(&self, rng: &mut R) -> PathCenter {
        self.pair_centers(rng).0
    }

    fn next_month<R: Rng + ?Sized>(&self, rng: &mut R, center: &mut PathCenter, out: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut shock);
        self.write_growth(center, &shock, out);
    }
}

impl AntitheticPairs for LognormalModel {
    type PairState = (PathCenter, PathCenter);

    fn start_pair<R: Rng + ?Sized>(&self, rng: &mut R) -> Self::PairState {
        self.pair_centers(rng)
    }

    fn next_pair<R: Rng + ?Sized>(&self, rng: &mut R, centers: &Self::PairState, plus: &mut [f64], minus: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut shock);
        self.write_pair(centers, &shock, plus, minus);
    }
}

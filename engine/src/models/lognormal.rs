//! Multivariate lognormal monthly returns (methodology §3.1):
//! x = m + diag(σ) · L · z with L the Cholesky factor of the correlation matrix and
//! z independent standard normals; the growth factor of asset k is exp(x_k).
//! Factoring the correlation (not the covariance) keeps zero volatilities valid (V1).

use rand_core::Rng;
use rand_distr::{Distribution, StandardNormal};

use super::{AntitheticPairs, MonthlyReturns};
use crate::linalg::cholesky;
use crate::spec::MAX_ASSETS;

pub struct LognormalModel {
    k: usize,
    /// exp(m_k − ln(1 + inflation)): the growth factor at z = 0.
    center: [f64; MAX_ASSETS],
    /// diag(σ) · L, row-major k × k, lower triangular.
    scale: Vec<f64>,
}

impl LognormalModel {
    /// `log_deflator` = ln(1 + monthly inflation) for real returns, 0 for nominal.
    pub fn new(log_mean: &[f64], log_vol: &[f64], correlation: &[Vec<f64>], log_deflator: f64) -> Result<Self, String> {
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
        Ok(Self { k, center, scale })
    }

    /// Draws one shock vector and writes the growth factors for +z and −z (antithetic pair).
    pub fn fill_pair<R: Rng + ?Sized>(&self, rng: &mut R, plus: &mut [f64], minus: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut shock);
        self.write_pair(&shock, plus, minus);
    }

    /// Growth factors center·e^{+shock} and center·e^{−shock} (one exp per asset).
    pub(crate) fn write_pair(&self, shock: &[f64; MAX_ASSETS], plus: &mut [f64], minus: &mut [f64]) {
        for i in 0..self.k {
            let e = libm::exp(shock[i]);
            plus[i] = self.center[i] * e;
            minus[i] = self.center[i] / e;
        }
    }

    /// Growth factors center·e^{shock}.
    pub(crate) fn write_growth(&self, shock: &[f64; MAX_ASSETS], out: &mut [f64]) {
        for i in 0..self.k {
            out[i] = self.center[i] * libm::exp(shock[i]);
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
    type PathState = ();

    fn start_path<R: Rng + ?Sized>(&self, _rng: &mut R) {}

    fn next_month<R: Rng + ?Sized>(&self, rng: &mut R, _state: &mut (), out: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.correlated_shock(rng, &mut shock);
        self.write_growth(&shock, out);
    }
}

impl AntitheticPairs for LognormalModel {
    fn fill_pair<R: Rng + ?Sized>(&self, rng: &mut R, plus: &mut [f64], minus: &mut [f64]) {
        LognormalModel::fill_pair(self, rng, plus, minus);
    }
}

//! Correlated Student-t monthly log returns (methodology §3.3):
//! x = m + diag(σ) · L · y · √((ν − 2)/s), with y independent standard normals, L the Cholesky
//! factor of the correlation matrix and s ~ χ²(ν) drawn once per month and shared by all assets.
//! The factor √((ν − 2)/s) = √((ν − 2)/ν) / √(s/ν) keeps the covariance at diag(σ)·C·diag(σ).
//! Antithetic pairs use (y, s) and (−y, s); t is symmetric, so the pair is valid.

use rand::RngExt;
use rand_core::Rng;
use rand_distr::{Distribution, StandardNormal};

use super::lognormal::LognormalModel;
use super::{AntitheticPairs, MonthlyReturns};
use crate::spec::MAX_ASSETS;

/// χ²(ν) = 2·Gamma(ν/2), sampled with Marsaglia & Tsang (2000), "A simple method for generating
/// gamma variables", ACM TOMS 26(3). Valid for shape ν/2 ≥ 1, i.e. ν ≥ 2. Uses `libm` so the
/// native and wasm builds give identical bits.
#[derive(Clone, Copy, Debug)]
pub struct ChiSquared {
    d: f64,
    c: f64,
}

impl ChiSquared {
    pub fn new(nu: f64) -> Self {
        let d = nu / 2.0 - 1.0 / 3.0;
        Self { d, c: 1.0 / libm::sqrt(9.0 * d) }
    }

    pub fn sample<R: Rng + ?Sized>(&self, rng: &mut R) -> f64 {
        loop {
            let x: f64 = StandardNormal.sample(rng);
            let v = 1.0 + self.c * x;
            if v <= 0.0 {
                continue;
            }
            let v = v * v * v;
            let u: f64 = rng.random::<f64>();
            let x2 = x * x;
            if u < 1.0 - 0.0331 * x2 * x2 || libm::log(u) < 0.5 * x2 + self.d * (1.0 - v + libm::log(v)) {
                return 2.0 * self.d * v;
            }
        }
    }
}

pub struct StudentTModel {
    /// Same center and diag(σ)·L as the lognormal model with these parameters.
    normal: LognormalModel,
    chi_squared: ChiSquared,
    nu: f64,
}

impl StudentTModel {
    /// `log_deflator` = ln(1 + monthly inflation) for real returns, 0 for nominal.
    pub fn new(log_mean: &[f64], log_vol: &[f64], correlation: &[Vec<f64>], nu: f64, log_deflator: f64) -> Result<Self, String> {
        let normal = LognormalModel::new(log_mean, log_vol, correlation, log_deflator)?;
        Ok(Self { normal, chi_squared: ChiSquared::new(nu), nu })
    }

    pub fn degrees_of_freedom(&self) -> f64 {
        self.nu
    }

    /// diag(σ)·L·y·√((ν − 2)/s) for fresh y and s.
    fn shock<R: Rng + ?Sized>(&self, rng: &mut R, shock: &mut [f64; MAX_ASSETS]) {
        self.normal.correlated_shock(rng, shock);
        let scale = libm::sqrt((self.nu - 2.0) / self.chi_squared.sample(rng));
        shock.iter_mut().take(self.normal.assets()).for_each(|x| *x *= scale);
    }

    /// Draws one shock and writes the growth factors for +shock and −shock.
    pub fn fill_pair<R: Rng + ?Sized>(&self, rng: &mut R, plus: &mut [f64], minus: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.shock(rng, &mut shock);
        self.normal.write_pair(&shock, plus, minus);
    }
}

impl MonthlyReturns for StudentTModel {
    type PathState = ();

    fn start_path<R: Rng + ?Sized>(&self, _rng: &mut R) {}

    fn next_month<R: Rng + ?Sized>(&self, rng: &mut R, _state: &mut (), out: &mut [f64]) {
        let mut shock = [0.0; MAX_ASSETS];
        self.shock(rng, &mut shock);
        self.normal.write_growth(&shock, out);
    }
}

impl AntitheticPairs for StudentTModel {
    fn fill_pair<R: Rng + ?Sized>(&self, rng: &mut R, plus: &mut [f64], minus: &mut [f64]) {
        StudentTModel::fill_pair(self, rng, plus, minus);
    }
}

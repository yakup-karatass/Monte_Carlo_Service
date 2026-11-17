//! `EngineSpec`: the resolved, versioned input of the engine (ADR-005, ADR-011).
//! All numbers are already converted (monthly log parameters, monthly inflation);
//! the format is documented in `engine/README.md`.

use serde::{Deserialize, Serialize};

use crate::spec_validation::validate;

/// Version of the EngineSpec format. Bump on any incompatible change.
pub const SPEC_VERSION: &str = "1";

/// Most assets a spec may hold; per-step buffers live on the stack at this size.
pub const MAX_ASSETS: usize = 10;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EngineSpec {
    pub spec_version: String,
    /// Asset ids; every per-asset array below uses this order.
    pub assets: Vec<String>,
    pub lognormal: Option<LognormalSpec>,
    /// Correlated Student-t model (methodology §3.3); absent or null if not run.
    #[serde(default)]
    pub student_t: Option<StudentTSpec>,
    /// Monthly history, used by the bootstrap and by historical replay.
    pub historical: Option<HistoricalSpec>,
    /// If true, returns are deflated to real values (see `inflation_monthly` / historical inflation).
    pub real_returns: bool,
    /// Monthly inflation rate used when `real_returns` and no historical inflation applies.
    pub inflation_monthly: f64,
    pub portfolios: Vec<PortfolioWeights>,
    pub horizon_years: u32,
    pub initial_amount: f64,
    /// Per month; negative = withdrawal.
    pub monthly_contribution: f64,
    /// Yearly growth of the monthly contribution, decimal.
    pub contribution_growth: f64,
    pub annual_fee: f64,
    pub rebalancing: Rebalancing,
    pub goal_amount: Option<f64>,
    /// Paths per (model, portfolio) for the sampled models; replay uses one path per window.
    pub path_count: u32,
    pub batch_size: u32,
    /// Master seed: decimal string of a u64 (JSON numbers cannot hold every u64).
    pub seed: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LognormalSpec {
    /// Monthly mean of ln(1 + r), nominal (methodology §3.1: `log_mean`, m).
    pub log_mean: Vec<f64>,
    /// Monthly standard deviation of ln(1 + r) (`log_vol`, σ).
    pub log_vol: Vec<f64>,
    /// Correlation of monthly log returns.
    pub correlation: Vec<Vec<f64>>,
    /// Antithetic pairs (ADR-009): paths 2j and 2j+1 use shocks z and −z.
    pub antithetic: bool,
    /// Parameter uncertainty (methodology §3.6): months of data the log means stand for. Each
    /// path draws its own mean once from N(logMean, Σ/E); absent or null = means taken as exact.
    #[serde(default)]
    pub mean_estimation_months: Option<f64>,
}

/// Same parameters as the lognormal model plus the degrees of freedom ν (> 2). The shocks are
/// scaled by √((ν − 2)/ν), so the covariance of the monthly log returns is still diag(σ)·C·diag(σ).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StudentTSpec {
    pub log_mean: Vec<f64>,
    pub log_vol: Vec<f64>,
    pub correlation: Vec<Vec<f64>>,
    pub degrees_of_freedom: f64,
    /// Antithetic pairs: paths 2j and 2j+1 use (y, s) and (−y, s).
    pub antithetic: bool,
    /// As `LognormalSpec::mean_estimation_months`.
    #[serde(default)]
    pub mean_estimation_months: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HistoricalSpec {
    /// Monthly nominal simple returns, `returns[month][asset]`.
    pub returns: Vec<Vec<f64>>,
    /// Monthly inflation aligned with `returns`, used when `real_returns`.
    pub inflation: Option<Vec<f64>>,
    /// Mean block length in months; `null` = automatic (Politis–White).
    pub block_length: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PortfolioWeights {
    pub id: String,
    /// Target weights in asset order; non-negative, sum to 1.
    pub weights: Vec<f64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Rebalancing {
    None,
    Monthly,
    Yearly,
}

/// The return models.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModelKind {
    Lognormal,
    Bootstrap,
    StudentT,
    /// Historical sequence replay (deterministic; one path per historical window).
    Replay,
}

impl ModelKind {
    pub const ALL: [ModelKind; 4] = [ModelKind::Lognormal, ModelKind::Bootstrap, ModelKind::StudentT, ModelKind::Replay];

    /// Stable code used in seeding; never reorder.
    pub fn index(self) -> u64 {
        match self {
            ModelKind::Lognormal => 0,
            ModelKind::Bootstrap => 1,
            ModelKind::StudentT => 2,
            ModelKind::Replay => 3,
        }
    }

    /// The model id of the app contract (`ModelId`).
    pub fn id(self) -> &'static str {
        match self {
            ModelKind::Lognormal => "lognormal",
            ModelKind::Bootstrap => "bootstrap",
            ModelKind::StudentT => "studentT",
            ModelKind::Replay => "replay",
        }
    }

    pub fn from_id(id: &str) -> Result<Self, String> {
        Self::ALL.into_iter().find(|m| m.id() == id).ok_or_else(|| format!("unknown model \"{id}\""))
    }
}

impl EngineSpec {
    /// Parses and validates; returns every validation error at once.
    pub fn parse(json: &str) -> Result<EngineSpec, Vec<String>> {
        let spec: EngineSpec =
            serde_json::from_str(json).map_err(|e| vec![format!("engine spec is not valid: {e}")])?;
        let errors = validate(&spec);
        if errors.is_empty() {
            Ok(spec)
        } else {
            Err(errors)
        }
    }

    pub fn master_seed(&self) -> Result<u64, String> {
        self.seed
            .parse::<u64>()
            .map_err(|_| format!("seed must be a decimal u64 string, got \"{}\"", self.seed))
    }

    pub fn horizon_months(&self) -> usize {
        self.horizon_years as usize * 12
    }

    pub fn batch_count(&self) -> usize {
        (self.path_count as usize).div_ceil(self.batch_size as usize)
    }
}

//! A prepared engine and the per-batch run (ADR-004, ADR-005, ADR-006).
//!
//! Path `p` of a run lives in batch `p / batchSize`. A batch's output depends only on
//! the spec and its `BatchKey`, so batches can run in any order on any worker.
//! Replay has one path per historical window instead of `pathCount` paths.

use serde::Serialize;

use crate::models::bootstrap::{BlockLengthMethod, BootstrapModel};
use crate::models::historical::HistoricalGrowth;
use crate::models::lognormal::LognormalModel;
use crate::models::replay::ReplayModel;
use crate::models::student_t::StudentTModel;
use crate::plan::CashFlowPlan;
use crate::runner::{run_antithetic, run_independent, run_windows, Recorder};
use crate::scenario::PathRules;
use crate::seed::{rng_for, BatchKey};
use crate::spec::{EngineSpec, ModelKind, SPEC_VERSION};
use crate::ENGINE_VERSION;

pub const FLAG_GOAL_REACHED: u8 = 1;
pub const FLAG_RUINED: u8 = 2;

/// Per-path summaries of one batch (ADR-006). `yearly_wealth` is row-major paths × years.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BatchOutput {
    pub path_count: usize,
    pub years: usize,
    pub yearly_wealth: Vec<f32>,
    pub terminal_wealth: Vec<f64>,
    pub max_drawdown: Vec<f32>,
    pub flags: Vec<u8>,
}

impl BatchOutput {
    pub(crate) fn with_capacity(paths: usize, years: usize) -> Self {
        Self {
            path_count: 0,
            years,
            yearly_wealth: Vec::with_capacity(paths * years),
            terminal_wealth: Vec::with_capacity(paths),
            max_drawdown: Vec::with_capacity(paths),
            flags: Vec::with_capacity(paths),
        }
    }

    /// Concatenates `other` after `self` (merge in batch-index order).
    pub fn append(&mut self, other: BatchOutput) {
        self.path_count += other.path_count;
        self.years = other.years;
        self.yearly_wealth.extend(other.yearly_wealth);
        self.terminal_wealth.extend(other.terminal_wealth);
        self.max_drawdown.extend(other.max_drawdown);
        self.flags.extend(other.flags);
    }
}

/// Facts about a prepared spec that the UI shows (block length, totals, replay windows).
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub engine_version: &'static str,
    pub spec_version: &'static str,
    /// Batches of each sampled model (lognormal, bootstrap, Student-t).
    pub batch_count: usize,
    pub total_contributed: f64,
    pub block_length: Option<f64>,
    /// "automatic" | "fixed" | "fallback"
    pub block_length_method: Option<&'static str>,
    /// Historical windows of the horizon's length (replay paths); 0 without history or when
    /// the history is shorter than the horizon.
    pub replay_windows: usize,
    /// Months of history in the spec (0 without history).
    pub history_months: usize,
    /// Student-t degrees of freedom, if that model is in the spec.
    pub degrees_of_freedom: Option<f64>,
}

pub struct Engine {
    spec: EngineSpec,
    master_seed: u64,
    plan: CashFlowPlan,
    lognormal: Option<LognormalModel>,
    student_t: Option<StudentTModel>,
    bootstrap: Option<BootstrapModel>,
    replay: Option<ReplayModel>,
}

impl Engine {
    pub fn from_json(json: &str) -> Result<Engine, Vec<String>> {
        let spec = EngineSpec::parse(json)?;
        Self::new(spec).map_err(|e| vec![e])
    }

    pub fn new(spec: EngineSpec) -> Result<Engine, String> {
        let master_seed = spec.master_seed()?;
        let plan = CashFlowPlan::new(
            spec.initial_amount,
            spec.monthly_contribution,
            spec.contribution_growth,
            spec.horizon_months(),
        );
        let log_deflator = if spec.real_returns { libm::log1p(spec.inflation_monthly) } else { 0.0 };
        let lognormal = spec
            .lognormal
            .as_ref()
            .map(|l| LognormalModel::new(&l.log_mean, &l.log_vol, &l.correlation, log_deflator, l.mean_estimation_months))
            .transpose()?;
        let student_t = spec
            .student_t
            .as_ref()
            .map(|t| {
                let e = t.mean_estimation_months;
                StudentTModel::new(&t.log_mean, &t.log_vol, &t.correlation, t.degrees_of_freedom, log_deflator, e)
            })
            .transpose()?;
        let history = spec.historical.as_ref().map(|h| {
            let constant = vec![spec.inflation_monthly; h.returns.len()];
            let inflation = match (spec.real_returns, &h.inflation) {
                (false, _) => None,
                (true, Some(series)) => Some(series.as_slice()),
                (true, None) => Some(constant.as_slice()),
            };
            HistoricalGrowth::new(&h.returns, inflation)
        });
        let block_length = spec.historical.as_ref().and_then(|h| h.block_length);
        let replay = history.clone().map(|g| ReplayModel::new(g, spec.horizon_months()));
        let bootstrap = history.map(|g| BootstrapModel::new(g, block_length));
        Ok(Engine { spec, master_seed, plan, lognormal, student_t, bootstrap, replay })
    }

    pub fn spec(&self) -> &EngineSpec {
        &self.spec
    }

    /// Batches of each sampled model (all but replay).
    pub fn batch_count(&self) -> usize {
        self.spec.batch_count()
    }

    /// Paths of one (model, portfolio): `pathCount`, or the number of windows for replay.
    pub fn paths_for(&self, model: ModelKind) -> usize {
        match model {
            ModelKind::Replay => self.replay.as_ref().map_or(0, ReplayModel::windows),
            _ => self.spec.path_count as usize,
        }
    }

    pub fn batch_count_for(&self, model: ModelKind) -> usize {
        self.paths_for(model).div_ceil(self.spec.batch_size as usize)
    }

    /// Whether `model` runs antithetic pairs.
    pub fn antithetic(&self, model: ModelKind) -> bool {
        match model {
            ModelKind::Lognormal => self.spec.lognormal.as_ref().is_some_and(|l| l.antithetic),
            ModelKind::StudentT => self.spec.student_t.as_ref().is_some_and(|t| t.antithetic),
            ModelKind::Bootstrap | ModelKind::Replay => false,
        }
    }

    /// Whether the spec has what `model` needs.
    pub fn has_model(&self, model: ModelKind) -> bool {
        match model {
            ModelKind::Lognormal => self.lognormal.is_some(),
            ModelKind::StudentT => self.student_t.is_some(),
            ModelKind::Bootstrap => self.bootstrap.is_some(),
            ModelKind::Replay => self.replay.is_some(),
        }
    }

    pub fn info(&self) -> EngineInfo {
        EngineInfo {
            engine_version: ENGINE_VERSION,
            spec_version: SPEC_VERSION,
            batch_count: self.batch_count(),
            total_contributed: self.plan.total_contributed(),
            block_length: self.bootstrap.as_ref().map(BootstrapModel::block_length),
            block_length_method: self.bootstrap.as_ref().map(|b| match b.block_length_method() {
                BlockLengthMethod::Automatic => "automatic",
                BlockLengthMethod::Fixed => "fixed",
                BlockLengthMethod::Fallback => "fallback",
            }),
            replay_windows: self.paths_for(ModelKind::Replay),
            history_months: self.replay.as_ref().map_or(0, ReplayModel::history_months),
            degrees_of_freedom: self.student_t.as_ref().map(StudentTModel::degrees_of_freedom),
        }
    }

    /// Runs batch `batch_index` of (`model`, `portfolio_index`).
    pub fn run_batch(&self, model: ModelKind, portfolio_index: usize, batch_index: usize) -> Result<BatchOutput, String> {
        let portfolio = self
            .spec
            .portfolios
            .get(portfolio_index)
            .ok_or_else(|| format!("portfolio index {portfolio_index} out of range"))?;
        self.check_runnable(model)?;
        if batch_index >= self.batch_count_for(model) {
            return Err(format!("batch index {batch_index} out of range"));
        }
        let size = self.spec.batch_size as usize;
        let first = batch_index * size;
        let paths = size.min(self.paths_for(model) - first);
        let mut rng = rng_for(BatchKey {
            master_seed: self.master_seed,
            model_index: model.index(),
            portfolio_index: portfolio_index as u64,
            batch_index: batch_index as u64,
        });
        let rules = PathRules {
            plan: &self.plan,
            weights: &portfolio.weights,
            fee_factor: 1.0 - self.spec.annual_fee / 12.0,
            rebalancing: self.spec.rebalancing,
        };
        let mut recorder = Recorder::new(paths, self.spec.horizon_years as usize, self.spec.goal_amount);
        let antithetic = self.antithetic(model);
        match (model, antithetic) {
            (ModelKind::Lognormal, true) => run_antithetic(self.lognormal.as_ref().unwrap(), &mut rng, &rules, paths, &mut recorder),
            (ModelKind::Lognormal, false) => run_independent(self.lognormal.as_ref().unwrap(), &mut rng, &rules, paths, &mut recorder),
            (ModelKind::StudentT, true) => run_antithetic(self.student_t.as_ref().unwrap(), &mut rng, &rules, paths, &mut recorder),
            (ModelKind::StudentT, false) => run_independent(self.student_t.as_ref().unwrap(), &mut rng, &rules, paths, &mut recorder),
            (ModelKind::Bootstrap, _) => run_independent(self.bootstrap.as_ref().unwrap(), &mut rng, &rules, paths, &mut recorder),
            (ModelKind::Replay, _) => run_windows(self.replay.as_ref().unwrap(), &rules, first, paths, &mut recorder),
        }
        Ok(recorder.out)
    }

    /// The model's section is in the spec, and replay has at least one window.
    fn check_runnable(&self, model: ModelKind) -> Result<(), String> {
        if !self.has_model(model) {
            return Err(match model {
                ModelKind::Lognormal => "spec has no lognormal parameters".into(),
                ModelKind::StudentT => "spec has no Student-t parameters".into(),
                ModelKind::Bootstrap | ModelKind::Replay => "spec has no historical data".into(),
            });
        }
        if model == ModelKind::Replay && self.paths_for(model) == 0 {
            let months = self.replay.as_ref().map_or(0, ReplayModel::history_months);
            return Err(format!(
                "historical replay: the history ({months} months) is shorter than the horizon ({} months)",
                self.spec.horizon_months()
            ));
        }
        Ok(())
    }
}

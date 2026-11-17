//! The path loops of one batch: independent paths, antithetic pairs and replay windows.
//! Each writes per-path summaries through a `Recorder`.

use crate::batch::{BatchOutput, FLAG_GOAL_REACHED, FLAG_RUINED};
use crate::models::replay::ReplayModel;
use crate::models::{AntitheticPairs, MonthlyReturns};
use crate::scenario::{PathRules, PathState};
use crate::spec::MAX_ASSETS;

/// Collects per-path summaries.
pub(crate) struct Recorder {
    pub(crate) out: BatchOutput,
    goal: Option<f64>,
}

impl Recorder {
    pub(crate) fn new(paths: usize, years: usize, goal: Option<f64>) -> Self {
        Self { out: BatchOutput::with_capacity(paths, years), goal }
    }

    fn year_end(&mut self, wealth: f64) {
        self.out.yearly_wealth.push(wealth as f32);
    }

    fn finish(&mut self, terminal: f64, path: &PathState) {
        let mut flags = 0;
        if self.goal.is_some_and(|g| terminal >= g) {
            flags |= FLAG_GOAL_REACHED;
        }
        if path.ruined() {
            flags |= FLAG_RUINED;
        }
        self.out.terminal_wealth.push(terminal);
        self.out.max_drawdown.push(path.max_drawdown() as f32);
        self.out.flags.push(flags);
        self.out.path_count += 1;
    }
}

/// Runs one path; `month(t, growth)` writes the growth factors of month `t` (1-based).
fn run_path(rules: &PathRules, recorder: &mut Recorder, mut month: impl FnMut(usize, &mut [f64; MAX_ASSETS])) {
    let mut growth = [0.0; MAX_ASSETS];
    let mut path = PathState::new(rules);
    let mut wealth = rules.plan.initial();
    for t in 1..=rules.plan.months() {
        month(t, &mut growth);
        wealth = path.step(rules, t, &growth);
        if t % 12 == 0 {
            recorder.year_end(wealth);
        }
    }
    recorder.finish(wealth, &path);
}

pub(crate) fn run_independent<M: MonthlyReturns, R: rand_core::Rng>(
    model: &M,
    rng: &mut R,
    rules: &PathRules,
    paths: usize,
    recorder: &mut Recorder,
) {
    for _ in 0..paths {
        let mut state = model.start_path(rng);
        run_path(rules, recorder, |_, growth| model.next_month(rng, &mut state, growth));
    }
}

/// Windows `first .. first + count` of the replay, in order.
pub(crate) fn run_windows(model: &ReplayModel, rules: &PathRules, first: usize, count: usize, recorder: &mut Recorder) {
    let k = rules.weights.len();
    for w in first..first + count {
        run_path(rules, recorder, |t, growth| growth[..k].copy_from_slice(model.growth(w, t)));
    }
}

/// Paths 2j and 2j+1 use mirrored shocks (ADR-009). Yearly values are written in path order.
pub(crate) fn run_antithetic<M: AntitheticPairs, R: rand_core::Rng>(
    model: &M,
    rng: &mut R,
    rules: &PathRules,
    paths: usize,
    recorder: &mut Recorder,
) {
    let months = rules.plan.months();
    let years = months / 12;
    let (mut plus, mut minus) = ([0.0; MAX_ASSETS], [0.0; MAX_ASSETS]);
    let mut yearly_minus = vec![0.0; years];
    for _ in 0..paths / 2 {
        let (mut a, mut b) = (PathState::new(rules), PathState::new(rules));
        let (mut wa, mut wb) = (rules.plan.initial(), rules.plan.initial());
        let pair = model.start_pair(rng);
        for t in 1..=months {
            model.next_pair(rng, &pair, &mut plus, &mut minus);
            wa = a.step(rules, t, &plus);
            wb = b.step(rules, t, &minus);
            if t % 12 == 0 {
                recorder.year_end(wa);
                yearly_minus[t / 12 - 1] = wb;
            }
        }
        recorder.finish(wa, &a);
        yearly_minus.iter().for_each(|&w| recorder.year_end(w));
        recorder.finish(wb, &b);
    }
}

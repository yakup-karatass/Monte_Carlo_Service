//! The monthly loop for one path (methodology §2), in this fixed order:
//! 1 returns (given) → 2 grow holdings → 3 fee → 4 contribution / withdrawal
//! → 5 rebalance → 6 track peak, drawdown and yearly wealth.

use crate::plan::CashFlowPlan;
use crate::spec::{Rebalancing, MAX_ASSETS};

/// Fixed rules shared by every path of one (model, portfolio).
pub struct PathRules<'a> {
    pub plan: &'a CashFlowPlan,
    pub weights: &'a [f64],
    /// 1 − annualFee/12.
    pub fee_factor: f64,
    pub rebalancing: Rebalancing,
}

/// Running state of one path.
pub struct PathState {
    holdings: [f64; MAX_ASSETS],
    peak: f64,
    max_drawdown: f64,
    ruined: bool,
}

impl PathState {
    pub fn new(rules: &PathRules) -> Self {
        let initial = rules.plan.initial();
        let mut holdings = [0.0; MAX_ASSETS];
        for (h, w) in holdings.iter_mut().zip(rules.weights) {
            *h = initial * w;
        }
        Self { holdings, peak: initial, max_drawdown: 0.0, ruined: false }
    }

    /// Applies month `t` (1-based) with growth factors `growth[k] = 1 + r_k`; returns the wealth.
    pub fn step(&mut self, rules: &PathRules, t: usize, growth: &[f64]) -> f64 {
        if self.ruined {
            return 0.0;
        }
        let k = rules.weights.len();
        let holdings = &mut self.holdings[..k];
        for (h, g) in holdings.iter_mut().zip(growth) {
            *h *= g * rules.fee_factor;
        }
        let mut wealth: f64 = holdings.iter().sum();
        let c = rules.plan.contribution(t);
        if c >= 0.0 {
            for (h, w) in holdings.iter_mut().zip(rules.weights) {
                *h += c * w;
            }
            wealth += c;
        } else if wealth + c <= 0.0 {
            holdings.fill(0.0);
            self.ruined = true;
            self.max_drawdown = 1.0;
            return 0.0;
        } else {
            let scale = (wealth + c) / wealth;
            holdings.iter_mut().for_each(|h| *h *= scale);
            wealth += c;
        }
        let rebalance = match rules.rebalancing {
            Rebalancing::None => false,
            Rebalancing::Monthly => true,
            Rebalancing::Yearly => t.is_multiple_of(12),
        };
        if rebalance {
            for (h, w) in holdings.iter_mut().zip(rules.weights) {
                *h = wealth * w;
            }
        }
        if wealth > self.peak {
            self.peak = wealth;
        } else if self.peak > 0.0 {
            self.max_drawdown = self.max_drawdown.max((self.peak - wealth) / self.peak);
        }
        wealth
    }

    pub fn max_drawdown(&self) -> f64 {
        self.max_drawdown
    }

    pub fn ruined(&self) -> bool {
        self.ruined
    }
}

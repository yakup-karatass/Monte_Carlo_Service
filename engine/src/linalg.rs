//! Small dense linear algebra: Cholesky factor of a correlation matrix.

/// Pivots and residuals smaller than this are treated as zero, so a positive
/// semi-definite matrix (for example perfect correlation) is accepted.
const TOLERANCE: f64 = 1e-10;

/// Lower-triangular Cholesky factor `L` (row-major, `k × k`) with `a = L Lᵀ`.
/// Accepts positive semi-definite matrices; errors if `a` is not PSD.
pub fn cholesky(a: &[Vec<f64>]) -> Result<Vec<f64>, String> {
    let k = a.len();
    let mut l = vec![0.0; k * k];
    for j in 0..k {
        let pivot = a[j][j] - (0..j).map(|p| l[j * k + p] * l[j * k + p]).sum::<f64>();
        if pivot < -TOLERANCE {
            return Err(format!("matrix is not positive semi-definite (pivot {pivot:.3e} at row {j})"));
        }
        let diag = pivot.max(0.0).sqrt();
        l[j * k + j] = diag;
        for i in (j + 1)..k {
            let residual = a[i][j] - (0..j).map(|p| l[i * k + p] * l[j * k + p]).sum::<f64>();
            if diag > TOLERANCE {
                l[i * k + j] = residual / diag;
            } else if residual.abs() > 1e-8 {
                return Err(format!("matrix is not positive semi-definite (row {i}, column {j})"));
            }
        }
    }
    Ok(l)
}

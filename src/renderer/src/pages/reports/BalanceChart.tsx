import type { BalanceChartModel } from './cashflow-model'

/**
 * Günlük tahmini bakiye: düz çubuklar, sıfır çizgisinin üstünde artı (logo mavisi), altında eksi
 * (durum rengi kırmızı; anlamı ayrıca uyarı metninde ve tabloda yazılıdır). Gradyan/gölge/3B yok.
 */
export function BalanceChart({ chart }: { chart: BalanceChartModel }): React.JSX.Element {
  const upper = `${String(chart.zeroPercent)}%`
  const lower = `${String(100 - chart.zeroPercent)}%`
  const hasNegative = chart.bars.some((b) => b.negative)
  return (
    <div>
      <div className="mht-chart-frame">
        <div className="mht-balance-axis" aria-hidden>
          {chart.zeroPercent > 0 ? <span style={{ top: 0 }}>{chart.topLabel}</span> : null}
          <span style={{ top: upper }} className="mht-balance-axis-zero">
            0 ₺
          </span>
          {chart.bottomLabel ? <span style={{ top: '100%' }}>{chart.bottomLabel}</span> : null}
        </div>
        <div className="mht-balance-chart" role="img" aria-label={chart.summary}>
          {chart.bars.map((bar) => (
            <div className="mht-balance-col" key={bar.date} title={bar.title}>
              <div className="mht-balance-plot">
                <div className="mht-balance-upper" style={{ height: upper }}>
                  {!bar.negative && bar.percent > 0 ? (
                    <div
                      className="mht-balance-bar"
                      style={{ height: `${String(bar.percent)}%` }}
                    />
                  ) : null}
                </div>
                <div className="mht-balance-lower" style={{ height: lower }}>
                  {bar.negative ? (
                    <div
                      className="mht-balance-bar mht-balance-bar-negative"
                      style={{ height: `${String(bar.percent)}%` }}
                    />
                  ) : null}
                </div>
              </div>
              <span className="mht-chart-label">{bar.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mht-chart-legend">
        <span>
          <i className="mht-chart-swatch mht-chart-bar-primary" />
          Gün sonu tahmini bakiye
        </span>
        {hasNegative ? (
          <span>
            <i className="mht-chart-swatch mht-balance-bar-negative" />
            Eksi bakiye
          </span>
        ) : null}
      </div>
    </div>
  )
}

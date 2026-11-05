import { type ChartDefinition, barPercent, chartMax, chartSummary } from './dashboard-model'

/** Düz çubuk grafik: yalnızca CSS ile, gradyan/gölge/3B yok. Değerler örnek veridir. */
export function FlatBarChart({ chart }: { chart: ChartDefinition }): React.JSX.Element {
  const max = chartMax(chart)
  return (
    <div>
      <div className="mht-chart" role="img" aria-label={`${chart.title}. ${chartSummary(chart)}`}>
        {chart.categories.map((category, i) => (
          <div className="mht-chart-col" key={category}>
            <div className="mht-chart-bars">
              {chart.series.map((s) => (
                <div
                  key={s.label}
                  className={`mht-chart-bar mht-chart-bar-${s.tone}`}
                  style={{ height: `${barPercent(s.values[i] ?? 0, max)}%` }}
                />
              ))}
            </div>
            <span className="mht-chart-label">{category}</span>
          </div>
        ))}
      </div>
      {chart.series.length > 1 ? (
        <div className="mht-chart-legend">
          {chart.series.map((s) => (
            <span key={s.label}>
              <i className={`mht-chart-swatch mht-chart-bar-${s.tone}`} />
              {s.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

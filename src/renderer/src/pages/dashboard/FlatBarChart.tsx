import {
  type ChartDefinition,
  axisLabel,
  axisMax,
  barPercent,
  barTitle,
  chartMax,
  chartSummary
} from './chart-model'

/**
 * Düz çubuk grafik: yalnızca CSS ile, gradyan/gölge/3B yok. Solda TL ekseni (tavan, yarısı, sıfır);
 * çubuğun üzerine gelince ay ve tam tutar görünür.
 */
export function FlatBarChart({ chart }: { chart: ChartDefinition }): React.JSX.Element {
  const max = axisMax(chartMax(chart))
  return (
    <div>
      <div className="mht-chart-frame">
        <div className="mht-chart-axis" aria-hidden>
          <span>{axisLabel(max)}</span>
          <span>{axisLabel(max / 2)}</span>
          <span>0 ₺</span>
        </div>
        <div className="mht-chart" role="img" aria-label={`${chart.title}. ${chartSummary(chart)}`}>
          {chart.categories.map((category, i) => (
            <div className="mht-chart-col" key={chart.categoryTitles[i] ?? category}>
              <div className="mht-chart-bars">
                {chart.series.map((s) => (
                  <div
                    key={s.label}
                    className={`mht-chart-bar mht-chart-bar-${s.tone}`}
                    title={barTitle(chart, s, i)}
                    style={{ height: `${barPercent(s.values[i] ?? 0, max)}%` }}
                  />
                ))}
              </div>
              <span className="mht-chart-label">{category}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mht-chart-legend">
        {chart.series.map((s) => (
          <span key={s.label}>
            <i className={`mht-chart-swatch mht-chart-bar-${s.tone}`} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  )
}

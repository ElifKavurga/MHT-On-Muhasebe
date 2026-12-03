import type { ErrorReportContext } from './schemas/error-report'

/**
 * Rapor metni. Önizleme ve (sonraki adımlarda) gönderim/kaydetme aynı işlevi kullanır: kullanıcı
 * ne görüyorsa o gider.
 */
export function composeErrorReport(description: string, context: ErrorReportContext): string {
  return [
    'MHT Ön Muhasebe hata raporu',
    '',
    'Açıklama:',
    description.trim() || '(henüz yazılmadı)',
    '',
    `Tarih (UTC): ${context.createdAt}`,
    `Uygulama sürümü: ${context.appVersion}`,
    `İşletim sistemi: ${context.os}`,
    `Kurulum kimliği: ${context.installationId ?? '(okunamadı)'}`,
    '',
    `Son günlük satırları (${context.logLines.length}):`,
    ...(context.logLines.length > 0 ? context.logLines : ['(günlük kaydı yok)'])
  ].join('\n')
}

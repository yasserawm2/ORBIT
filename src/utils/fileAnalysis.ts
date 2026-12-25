import { AnalyzedFile, CsvColumnStat, Language } from '../types/orbit';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'have',
  'will', 'about', 'more', 'than', 'also', 'each', 'only', 'over', 'they',
  'were', 'when', 'been', 'some', 'such', 'what', 'make', 'like', 'just',
  'not', 'are', 'but', 'can', 'has', 'was', 'all', 'our', 'use', 'using',
  'via', 'per', 'new', 'how', 'why', 'من', 'في', 'على', 'إلى', 'عن', 'مع',
  'هذا', 'هذه', 'التي', 'الذي', 'أو', 'ثم', 'كما', 'بين', 'عند', 'كان', 'أن',
]);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function analyzeFileContent(
  name: string,
  sizeBytes: number,
  rawText: string | null,
  language: Language = 'en'
): AnalyzedFile {
  const isAr = language === 'ar';
  const parts = name.split('.');
  const extension = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'file';
  const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const uploadedAt = new Date().toISOString();

  if (rawText === null) {
    return {
      id,
      name,
      extension,
      sizeBytes,
      uploadedAt,
      isReadableText: false,
      previewText: '',
      wordCount: 0,
      charCount: 0,
      lineCount: 0,
      readingMinutes: 0,
      topKeywords: [],
      summaryBullets: isAr
        ? [
            `تم حفظ البيانات الوصفية للملف ${name} (${formatBytes(sizeBytes)}).`,
            'ارفع ملفاً نصياً (.txt، .md) أو بيانات منظمة (.csv، .json) أو كود للتحليل الكامل.',
          ]
        : [
            `Stored metadata for ${name} (${formatBytes(sizeBytes)}).`,
            'Upload plain text (.txt, .md), structured data (.csv, .json), or code for full content parsing.',
          ],
      actionItems: isAr
        ? [`راجع الملف ${name} يدوياً وسجّل أبرز النقاط في الملاحظات الشخصية.`]
        : [`Review ${name} manually and record key takeaways in Personal Notes.`],
      suggestedQuestions: isAr
        ? [
            `أنشئ قائمة مراجعة للملف ${name}`,
            `اقترح قالباً لتلخيص ملف ${extension.toUpperCase()}`,
          ]
        : [
            `Create a review checklist for ${name}`,
            `Suggest a summary template for this ${extension.toUpperCase()} document`,
          ],
    };
  }

  const lines = rawText.split(/\r?\n/);
  const words = rawText.match(/[A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF_-]+/g) || [];
  const wordCount = words.length;
  const charCount = rawText.length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));

  const freq = new Map<string, number>();
  for (const w of words) {
    const clean = w.toLowerCase();
    if (clean.length < 3 || STOP_WORDS.has(clean) || /^\d+$/.test(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  const topKeywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([term, count]) => ({ term, count }));

  const actionCandidates = lines
    .map((l) => l.trim())
    .filter((l) => /^[-*•]\s+/.test(l) || /^\d+\.\s+/.test(l))
    .map((l) => l.replace(/^([-*•]|\d+\.)\s+/, '').trim())
    .filter((l) => l.length > 8 && l.length < 140);

  let csvStats: AnalyzedFile['csvStats'];
  if (extension === 'csv' && lines.filter((l) => l.trim()).length >= 2) {
    const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
    const headers = parseCsvLine(nonEmptyLines[0]);
    const dataRows = nonEmptyLines.slice(1).map(parseCsvLine);
    const columns: CsvColumnStat[] = headers.map((colName, idx) => {
      const values = dataRows.map((r) => (r[idx] ?? '').trim()).filter(Boolean);
      const numericValues = values
        .map((v) => Number(v.replace(/[%,$]/g, '')))
        .filter((n) => !Number.isNaN(n));
      const isNumeric = values.length > 0 && numericValues.length >= values.length * 0.7;
      const uniqueCount = new Set(values).size;
      if (isNumeric && numericValues.length > 0) {
        const min = Math.min(...numericValues);
        const max = Math.max(...numericValues);
        const avg = numericValues.reduce((a, b) => a + b, 0) / numericValues.length;
        return {
          name: colName || `Column ${idx + 1}`,
          type: 'numeric',
          nonEmpty: values.length,
          uniqueCount,
          min,
          max,
          avg: Number(avg.toFixed(1)),
        };
      }
      return {
        name: colName || `Column ${idx + 1}`,
        type: 'text',
        nonEmpty: values.length,
        uniqueCount,
      };
    });
    csvStats = {
      rowCount: dataRows.length,
      columnCount: headers.length,
      columns,
      sampleRows: dataRows.slice(0, 6),
    };
  }

  let jsonStats: AnalyzedFile['jsonStats'];
  if (extension === 'json') {
    try {
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        const firstKeys =
          parsed[0] && typeof parsed[0] === 'object' ? Object.keys(parsed[0]) : [];
        jsonStats = {
          topLevelType: `Array (${parsed.length} items)`,
          keyCount: firstKeys.length,
          keys: firstKeys.slice(0, 12),
        };
      } else if (parsed && typeof parsed === 'object') {
        const keys = Object.keys(parsed);
        jsonStats = {
          topLevelType: 'Object',
          keyCount: keys.length,
          keys: keys.slice(0, 12),
        };
      }
    } catch {
      // Leave jsonStats undefined if malformed JSON
    }
  }

  const summaryBullets: string[] = [];
  if (csvStats) {
    summaryBullets.push(
      isAr
        ? `مجموعة بيانات جدولية تضم ${csvStats.rowCount} صفاً و${csvStats.columnCount} أعمدة.`
        : `Tabular dataset containing ${csvStats.rowCount} rows and ${csvStats.columnCount} columns.`
    );
    const numCols = csvStats.columns.filter((c) => c.type === 'numeric');
    for (const c of numCols.slice(0, 3)) {
      summaryBullets.push(
        isAr
          ? `العمود ${c.name} يتراوح بين ${c.min} و${c.max} (المتوسط ${c.avg}).`
          : `${c.name} ranges from ${c.min} to ${c.max} (average ${c.avg}).`
      );
    }
  } else if (jsonStats) {
    summaryBullets.push(
      isAr
        ? `مستند JSON صالح (${jsonStats.topLevelType}) يحتوي على ${jsonStats.keyCount} حقول رئيسية.`
        : `Valid JSON document (${jsonStats.topLevelType}) exposing ${jsonStats.keyCount} primary keys.`
    );
    if (jsonStats.keys.length > 0) {
      summaryBullets.push(
        isAr
          ? `الحقول الرئيسية: ${jsonStats.keys.slice(0, 6).join(', ')}.`
          : `Primary fields: ${jsonStats.keys.slice(0, 6).join(', ')}.`
      );
    }
  } else {
    const headings = lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith('#'))
      .map((l) => l.replace(/^#+\s*/, ''))
      .slice(0, 3);
    if (headings.length > 0) {
      summaryBullets.push(
        isAr
          ? `أقسام المستند: ${headings.join(' · ')}.`
          : `Document sections: ${headings.join(' · ')}.`
      );
    }
    const meaningfulSentences = rawText
      .replace(/^#.*$/gm, '')
      .replace(/([.!?؟])\s+/g, '$1\n')
      .split(/\n+/)
      .map((s) => s.replace(/^[-*•]\s+/, '').trim())
      .filter((s) => s.length > 28 && s.length < 180)
      .slice(0, 3);
    summaryBullets.push(...meaningfulSentences);
  }

  if (summaryBullets.length === 0) {
    summaryBullets.push(
      isAr
        ? `تم تحليل ${wordCount} كلمة عبر ${lines.length} سطراً محلياً داخل المتصفح.`
        : `Parsed ${wordCount} words across ${lines.length} lines locally in browser memory.`
    );
  }

  const actionItems =
    actionCandidates.length > 0
      ? actionCandidates.slice(0, 5)
      : csvStats
      ? isAr
        ? [
            `راجع القيم القصوى في عمود ${csvStats.columns.find((c) => c.type === 'numeric')?.name || 'المؤشرات'}`,
            `شارك ملخص جدول ${name} مع فريقك`,
          ]
        : [
            `Review peak values in ${csvStats.columns.find((c) => c.type === 'numeric')?.name || 'metrics'}`,
            `Share summary table from ${name} with your team`,
          ]
      : isAr
      ? [
          `لخّص أبرز نتائج ${name} في الملاحظات الشخصية`,
          `حدّد خطوات المتابعة المستخلصة من ${name}`,
        ]
      : [
          `Summarize key findings from ${name} in Personal Notes`,
          `Identify follow-up owners based on ${name}`,
        ];

  const suggestedQuestions = csvStats
    ? isAr
      ? [
          `أبرز أهم اتجاه في بيانات ${name}`,
          `حوّل مؤشرات ${name} إلى ملخص تنفيذي`,
          `لخّص رؤى ${name} في نقاط عملية`,
        ]
      : [
          `Highlight the strongest trend in ${name}`,
          `Turn the key metrics from ${name} into a board summary`,
          `Translate the insights from ${name} into Arabic`,
        ]
    : isAr
    ? [
        `لخّص ${name} في 3 نقاط تنفيذية`,
        `استخرج المخاطر والأسئلة المفتوحة من ${name}`,
        `حوّل بنود العمل في ${name} إلى جدول مهام`,
      ]
    : [
        `Summarize ${name} into 3 executive bullets`,
        `Extract risks and open questions from ${name}`,
        `Turn the action items from ${name} into a schedule`,
      ];

  return {
    id,
    name,
    extension,
    sizeBytes,
    uploadedAt,
    isReadableText: true,
    previewText: rawText.slice(0, 16000),
    wordCount,
    charCount,
    lineCount: lines.length,
    readingMinutes,
    topKeywords,
    summaryBullets,
    actionItems,
    suggestedQuestions,
    csvStats,
    jsonStats,
  };
}

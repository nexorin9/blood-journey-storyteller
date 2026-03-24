import { z } from 'zod';
import type {
  RawTransfusionRow,
  ValidationError,
  ValidationResult,
  BatchValidationResult,
  TransfusionRecord,
} from '../types/index.js';
import {
  BloodTypeSchema,
  RhTypeSchema,
  BloodComponentSchema,
  EventTypeSchema,
  TransfusionReactionTypeSchema,
  RiskSeveritySchema,
  TransfusionRecordSchema,
  CSV_FIELD_MAPPINGS,
} from '../types/index.js';

/**
 * 字段名映射（反向查找，从标准字段名到原始别名）
 */
function getOriginalFieldName(standardField: string): string {
  const mapping = CSV_FIELD_MAPPINGS as Record<string, readonly string[]>;
  const aliases = mapping[standardField];
  return aliases?.[0] ?? standardField;
}

/**
 * 解析日期字符串，支持多种格式
 */
function parseDate(dateStr: string | undefined): Date | null {
  if (!dateStr || dateStr.trim() === '') return null;

  const trimmed = dateStr.trim();
  const formats = [
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/,
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
  ];

  for (const format of formats) {
    const match = trimmed.match(format);
    if (match) {
      const date = new Date(trimmed);
      if (!isNaN(date.getTime())) return date;
    }
  }

  const date = new Date(trimmed);
  if (!isNaN(date.getTime())) return date;
  return null;
}

/**
 * 将 RawTransfusionRow 转换为 TransfusionRecord（用于校验）
 */
function transformRowToRecord(
  row: RawTransfusionRow,
  rowNumber: number
): {
  record: Partial<TransfusionRecord>;
  errors: ValidationError[];
} {
  const errors: ValidationError[] = [];

  const bagNo = row.bagNo?.trim();
  const bloodTypeStr = row.bloodType?.trim();
  const rhTypeStr = row.rhType?.trim();
  const componentStr = row.component?.trim();
  const collectedAtStr = row.collectedAt?.trim();
  const expiredAtStr = row.expiredAt?.trim();
  const volumeMlStr = row.volumeMl?.trim();

  const patientId = row.patientId?.trim();
  const patientName = row.patientName?.trim();
  const department = row.department?.trim();
  const bedNo = row.bedNo?.trim();
  const diagnosis = row.diagnosis?.trim();
  const weightKgStr = row.weightKg?.trim();

  const eventTypeStr = row.eventType?.trim();
  const occurredAtStr = row.occurredAt?.trim();
  const participant = row.participant?.trim();
  const remark = row.remark?.trim();
  const relatedBagNo = row.relatedBagNo?.trim();
  const durationMinutesStr = row.durationMinutes?.trim();

  const reactionTypeStr = row.reactionType?.trim();
  const reactionSeverityStr = row.reactionSeverity?.trim();

  const prescriber = row.prescriber?.trim();
  const indication = row.indication?.trim();

  // 解析血袋信息
  let bloodType: z.infer<typeof BloodTypeSchema> | undefined;
  if (bloodTypeStr) {
    try {
      bloodType = BloodTypeSchema.parse(bloodTypeStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('bloodType'),
        message: `无效的血型值: "${bloodTypeStr}"，应为 A/B/AB/O 之一`,
        rowNumber,
      });
    }
  }

  let rhType: z.infer<typeof RhTypeSchema> | undefined;
  if (rhTypeStr) {
    try {
      rhType = RhTypeSchema.parse(rhTypeStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('rhType'),
        message: `无效的Rh血型值: "${rhTypeStr}"，应为 阳性/阴性/未知 之一`,
        rowNumber,
      });
    }
  }

  let component: z.infer<typeof BloodComponentSchema> | undefined;
  if (componentStr) {
    try {
      component = BloodComponentSchema.parse(componentStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('component'),
        message: `无效的血液成分: "${componentStr}"`,
        rowNumber,
      });
    }
  }

  const collectedAt = parseDate(collectedAtStr);
  if (!collectedAtStr) {
    errors.push({
      field: getOriginalFieldName('collectedAt'),
      message: '采血日期不能为空',
      rowNumber,
    });
  }

  const expiredAt = parseDate(expiredAtStr);
  if (!expiredAtStr) {
    errors.push({
      field: getOriginalFieldName('expiredAt'),
      message: '有效期不能为空',
      rowNumber,
    });
  }

  let volumeMl: number | undefined;
  if (volumeMlStr) {
    const num = Number(volumeMlStr);
    if (isNaN(num) || num <= 0) {
      errors.push({
        field: getOriginalFieldName('volumeMl'),
        message: `无效的血量值: "${volumeMlStr}"，应为正数`,
        rowNumber,
      });
    } else {
      volumeMl = num;
    }
  }

  // 解析患者信息
  if (!patientId) {
    errors.push({
      field: getOriginalFieldName('patientId'),
      message: '患者ID不能为空',
      rowNumber,
    });
  }

  if (!patientName) {
    errors.push({
      field: getOriginalFieldName('patientName'),
      message: '患者姓名不能为空',
      rowNumber,
    });
  }

  if (!department) {
    errors.push({
      field: getOriginalFieldName('department'),
      message: '科室不能为空',
      rowNumber,
    });
  }

  if (!bedNo) {
    errors.push({
      field: getOriginalFieldName('bedNo'),
      message: '床号不能为空',
      rowNumber,
    });
  }

  let weightKg: number | undefined;
  if (weightKgStr) {
    const num = Number(weightKgStr);
    if (isNaN(num) || num <= 0) {
      errors.push({
        field: getOriginalFieldName('weightKg'),
        message: `无效的体重值: "${weightKgStr}"，应为正数`,
        rowNumber,
      });
    } else {
      weightKg = num;
    }
  }

  // 解析事件信息
  let eventType: z.infer<typeof EventTypeSchema> | undefined;
  if (eventTypeStr) {
    try {
      eventType = EventTypeSchema.parse(eventTypeStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('eventType'),
        message: `无效的事件类型: "${eventTypeStr}"`,
        rowNumber,
      });
    }
  }

  const occurredAt = parseDate(occurredAtStr);
  if (!occurredAtStr) {
    errors.push({
      field: getOriginalFieldName('occurredAt'),
      message: '事件发生时间不能为空',
      rowNumber,
    });
  }

  let durationMinutes: number | undefined;
  if (durationMinutesStr) {
    const num = Number(durationMinutesStr);
    if (isNaN(num) || num < 0) {
      errors.push({
        field: getOriginalFieldName('durationMinutes'),
        message: `无效的持续时间: "${durationMinutesStr}"，应为非负数`,
        rowNumber,
      });
    } else {
      durationMinutes = num;
    }
  }

  // 解析反应信息
  let reactionType: z.infer<typeof TransfusionReactionTypeSchema> | undefined;
  if (reactionTypeStr && reactionTypeStr !== '无反应') {
    try {
      reactionType = TransfusionReactionTypeSchema.parse(reactionTypeStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('reactionType'),
        message: `无效的反应类型: "${reactionTypeStr}"`,
        rowNumber,
      });
    }
  }

  let reactionSeverity: z.infer<typeof RiskSeveritySchema> | undefined;
  if (reactionSeverityStr) {
    try {
      reactionSeverity = RiskSeveritySchema.parse(reactionSeverityStr);
    } catch {
      errors.push({
        field: getOriginalFieldName('reactionSeverity'),
        message: `无效的反应严重程度: "${reactionSeverityStr}"`,
        rowNumber,
      });
    }
  }

  // 日期交叉校验
  if (collectedAt && expiredAt && collectedAt >= expiredAt) {
    errors.push({
      field: getOriginalFieldName('expiredAt'),
      message: '有效期必须晚于采血日期',
      rowNumber,
    });
  }

  // 构建记录对象
  const record: Partial<TransfusionRecord> = {
    recordId: row.recordId?.trim() || `REC_${Date.now()}_${rowNumber}`,
    patient: {
      patientId: patientId || `PATIENT_${rowNumber}`,
      name: patientName || `患者${rowNumber}`,
      department: department || '未知科室',
      bedNo: bedNo || '未知床号',
      diagnosis,
      weightKg,
    },
    bloodProduct: {
      bagNo: bagNo || `BAG_${rowNumber}`,
      bloodType: bloodType || 'O',
      rhType: rhType || '未知',
      component: component || '红细胞',
      collectedAt: collectedAt || new Date(),
      expiredAt: expiredAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      volumeMl: volumeMl || 200,
    },
    events: [
      {
        eventType: eventType || '配血',
        occurredAt: occurredAt || new Date(),
        participant,
        remark,
        relatedBagNo,
        durationMinutes,
      },
    ],
    prescriber,
    indication,
  };

  // 处理输血反应
  if (reactionType) {
    record.reaction = {
      reactionType,
      occurredAt: occurredAt || new Date(),
      severity: reactionSeverity || 'WARNING',
    };
  }

  return { record, errors };
}

/**
 * 校验单条原始记录
 */
export function validateRecord(row: RawTransfusionRow, rowNumber: number): ValidationResult {
  const { record, errors } = transformRowToRecord(row, rowNumber);

  // 如果有字段级错误，直接返回失败
  if (errors.length > 0) {
    return {
      valid: false,
      errors,
    };
  }

  // 使用 Zod schema 进行深度校验
  try {
    const validated = TransfusionRecordSchema.parse(record);
    return {
      valid: true,
      errors: [],
      data: validated,
    };
  } catch (err) {
    if (err instanceof z.ZodError) {
      const zodErrors: ValidationError[] = err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
        rowNumber,
      }));
      return {
        valid: false,
        errors: zodErrors,
      };
    }
    return {
      valid: false,
      errors: [
        {
          field: 'unknown',
          message: err instanceof Error ? err.message : '未知校验错误',
          rowNumber,
        },
      ],
    };
  }
}

/**
 * 批量校验原始记录
 */
export function validateBatch(rows: RawTransfusionRow[]): BatchValidationResult {
  const results: ValidationResult[] = [];
  let valid = 0;
  let invalid = 0;

  // 按血袋号分组，将同一血袋的多行合并为一条记录
  const groupedRows = new Map<string, { rows: RawTransfusionRow[]; startRow: number }>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const bagNo = row.bagNo?.trim() || `BAG_UNKNOWN_${i}`;
    const existing = groupedRows.get(bagNo);
    if (existing) {
      existing.rows.push(row);
    } else {
      groupedRows.set(bagNo, { rows: [row], startRow: i + 1 });
    }
  }

  // 逐个血袋号校验
  for (const [_bagNo, { rows: groupRows, startRow }] of groupedRows.entries()) {
    // 取第一行作为主记录进行校验
    const firstRow = groupRows[0];
    const result = validateRecord(firstRow, startRow);

    if (result.valid && result.data && groupRows.length > 1) {
      // 合并同一血袋的多个事件
      for (let j = 1; j < groupRows.length; j++) {
        const extraRow = groupRows[j];
        const { record: extraRecord, errors: extraErrors } = transformRowToRecord(
          extraRow,
          startRow + j
        );

        if (extraErrors.length === 0 && extraRecord.events && extraRecord.events.length > 0) {
          result.data.events.push(...extraRecord.events);
        }
      }

      // 按时间排序事件
      result.data.events.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    }

    results.push(result);

    if (result.valid) {
      valid++;
    } else {
      invalid++;
    }
  }

  return {
    total: rows.length,
    valid,
    invalid,
    results,
  };
}

/**
 * 主入口：校验输血数据
 */
export function validateTransfusionData(rows: RawTransfusionRow[]): BatchValidationResult {
  return validateBatch(rows);
}

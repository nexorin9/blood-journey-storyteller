import Papa from 'papaparse';
import { readFile } from 'fs/promises';
import type {
  RawTransfusionRow,
  Patient,
  BloodProduct,
  BloodTransfusionEvent,
  TransfusionRecord,
} from '../types/index.js';
import {
  BloodTypeSchema,
  RhTypeSchema,
  BloodComponentSchema,
  EventTypeSchema,
  TransfusionRecordSchema,
  CSV_FIELD_MAPPINGS,
} from '../types/index.js';

export interface ParseResult<T> {
  success: boolean;
  data?: T;
  errors: ParseError[];
}

export interface ParseError {
  rowNumber: number;
  field: string;
  message: string;
  value?: unknown;
}

export interface BatchParseResult {
  total: number;
  successful: number;
  failed: number;
  records: TransfusionRecord[];
  errors: ParseError[];
}

/**
 * 根据字段别名映射表，将CSV列名转换为标准字段名
 */
function mapFieldName(columnName: string): string | null {
  const upperName = columnName.toUpperCase().trim();
  for (const [standardField, aliases] of Object.entries(CSV_FIELD_MAPPINGS)) {
    for (const alias of aliases) {
      if (alias.toUpperCase() === upperName || columnName.trim() === alias) {
        return standardField;
      }
    }
  }
  return null;
}

/**
 * 解析日期字符串，支持多种格式
 */
function parseDate(dateStr: string): Date | null {
  if (!dateStr || dateStr.trim() === '') return null;

  const trimmed = dateStr.trim();

  // 尝试多种日期格式
  const formats = [
    // YYYY-MM-DD HH:mm:ss
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    // YYYY-MM-DD HH:mm
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/,
    // YYYY-MM-DD
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
    // YYYY/MM/DD HH:mm:ss
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    // YYYY/MM/DD HH:mm
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/,
    // YYYY/MM/DD
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,
    // DD/MM/YYYY HH:mm:ss
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
    // DD/MM/YYYY
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
  ];

  for (const format of formats) {
    const match = trimmed.match(format);
    if (match) {
      const date = new Date(trimmed);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }

  // 最后尝试直接解析
  const date = new Date(trimmed);
  if (!isNaN(date.getTime())) {
    return date;
  }

  return null;
}

/**
 * 安全解析枚举值
 */
function parseEnum<T>(
  value: string | undefined,
  schema: { parse: (v: unknown) => T },
  fieldName: string,
  rowNumber: number,
  errors: ParseError[]
): T | undefined {
  if (!value || value.trim() === '') return undefined;

  try {
    return schema.parse(value.trim());
  } catch {
    errors.push({
      rowNumber,
      field: fieldName,
      message: `无效的枚举值: "${value}"`,
      value,
    });
    return undefined;
  }
}

/**
 * 安全解析字符串
 */
function parseString(value: string | undefined): string | undefined {
  if (!value || value.trim() === '') return undefined;
  return value.trim();
}

/**
 * 安全解析数字
 */
function parseNumber(
  value: string | undefined,
  fieldName: string,
  rowNumber: number,
  errors: ParseError[]
): number | undefined {
  if (!value || value.trim() === '') return undefined;

  const num = Number(value.trim());
  if (isNaN(num)) {
    errors.push({
      rowNumber,
      field: fieldName,
      message: `无效的数字: "${value}"`,
      value,
    });
    return undefined;
  }
  return num;
}

/**
 * 解析单行CSV数据为患者信息
 */
function parsePatient(
  row: Record<string, string>,
  rowNumber: number,
  errors: ParseError[]
): Patient {
  return {
    patientId: parseString(row.patientId) || `PATIENT_${rowNumber}`,
    name: parseString(row.patientName) || `患者${rowNumber}`,
    department: parseString(row.department) || '未知科室',
    bedNo: parseString(row.bedNo) || '未知床号',
    diagnosis: parseString(row.diagnosis),
    weightKg: parseNumber(row.weightKg, 'weightKg', rowNumber, errors),
  };
}

/**
 * 解析单行CSV数据为血液产品信息
 */
function parseBloodProduct(
  row: Record<string, string>,
  rowNumber: number,
  errors: ParseError[]
): BloodProduct {
  const collectedAt = parseDate(row.collectedAt || '');
  const expiredAt = parseDate(row.expiredAt || '');

  if (!collectedAt) {
    errors.push({
      rowNumber,
      field: 'collectedAt',
      message: '采血日期缺失或格式错误',
    });
  }
  if (!expiredAt) {
    errors.push({
      rowNumber,
      field: 'expiredAt',
      message: '有效期缺失或格式错误',
    });
  }

  const bloodType = parseEnum(row.bloodType, BloodTypeSchema, 'bloodType', rowNumber, errors);
  const rhType = parseEnum(row.rhType, RhTypeSchema, 'rhType', rowNumber, errors);
  const component = parseEnum(row.component, BloodComponentSchema, 'component', rowNumber, errors);
  const volumeMl = parseNumber(row.volumeMl, 'volumeMl', rowNumber, errors);

  return {
    bagNo: parseString(row.bagNo) || `BAG_${rowNumber}`,
    bloodType: bloodType || 'O',
    rhType: rhType || '未知',
    component: component || '红细胞',
    collectedAt: collectedAt || new Date(),
    expiredAt: expiredAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    volumeMl: volumeMl || 200,
  };
}

/**
 * 解析单行CSV数据为输血事件
 */
function parseEvent(
  row: Record<string, string>,
  rowNumber: number,
  errors: ParseError[]
): BloodTransfusionEvent | null {
  const eventTypeStr = row.eventType;
  if (!eventTypeStr || eventTypeStr.trim() === '') {
    return null; // 允许空事件行
  }

  const eventType = parseEnum(eventTypeStr, EventTypeSchema, 'eventType', rowNumber, errors);
  const occurredAt = parseDate(row.occurredAt || '');

  if (!occurredAt) {
    errors.push({
      rowNumber,
      field: 'occurredAt',
      message: '事件发生时间缺失或格式错误',
    });
  }

  return {
    eventType: eventType || '配血',
    occurredAt: occurredAt || new Date(),
    participant: parseString(row.participant),
    remark: parseString(row.remark),
    relatedBagNo: parseString(row.relatedBagNo),
    durationMinutes: parseNumber(row.durationMinutes, 'durationMinutes', rowNumber, errors),
  };
}

/**
 * 将原始行数据转换为标准格式
 */
function normalizeRow(row: RawTransfusionRow): Record<string, string> {
  const normalized: Record<string, string> = {};

  for (const [key, value] of Object.entries(row)) {
    const standardField = mapFieldName(key);
    if (standardField) {
      normalized[standardField] = value || '';
    } else {
      // 保留原始字段名
      normalized[key] = value || '';
    }
  }

  return normalized;
}

/**
 * 解析CSV文件内容
 */
export async function parseCSV(filePath: string): Promise<BatchParseResult> {
  const errors: ParseError[] = [];
  const records: TransfusionRecord[] = [];

  try {
    const fileContent = await readFile(filePath, 'utf-8');
    // 规范化行结尾（Windows \r\n → Unix \n），并统一每行字段数
    const lines = fileContent.split(/\r?\n/);
    const headerFieldCount = lines[0] ? lines[0].split(',').length : 0;

    const cleanedContent = lines
      .map((line) => {
        // 移除行尾的 \r（如果有）
        const cleanLine = line.replace(/\r$/, '');
        if (!cleanLine.trim()) return cleanLine;

        const fields = cleanLine.split(',');
        // 如果字段数大于表头定义，补齐到表头数量（末尾留空）
        while (fields.length > headerFieldCount) {
          fields.pop();
        }
        // 如果字段数小于表头定义，用空字符串补齐
        while (fields.length < headerFieldCount) {
          fields.push('');
        }
        return fields.join(',');
      })
      .join('\n');

    const result = Papa.parse<Record<string, string>>(cleanedContent, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
    });

    if (result.errors.length > 0) {
      for (const err of result.errors) {
        errors.push({
          rowNumber: err.row || 0,
          field: 'csv',
          message: err.message,
        });
      }
    }

    const rows = result.data;
    let currentRecord: Partial<TransfusionRecord> | null = null;
    let currentBagNo: string | null = null;

    for (let i = 0; i < rows.length; i++) {
      const rowNumber = i + 2; // CSV行号从2开始（1是表头）
      const rawRow = rows[i];
      const row = normalizeRow(rawRow);

      // 检查是否开始新的记录（通过血袋号判断）
      const bagNo: string | null = row.bagNo || currentBagNo;

      if (!currentRecord || bagNo !== currentBagNo) {
        // 保存之前的记录
        if (currentRecord?.events && currentRecord.events.length > 0) {
          try {
            const validated = TransfusionRecordSchema.parse(currentRecord);
            records.push(validated);
          } catch (err) {
            // 记录校验失败，收集错误
            if (err instanceof Error) {
              errors.push({
                rowNumber: rowNumber - (currentRecord.events?.length || 1),
                field: 'record',
                message: `记录校验失败: ${err.message}`,
              });
            }
          }
        }

        // 开始新记录
        const patient = parsePatient(row, rowNumber, errors);
        const bloodProduct = parseBloodProduct(row, rowNumber, errors);
        const event = parseEvent(row, rowNumber, errors);

        currentRecord = {
          recordId: `REC_${Date.now()}_${i}`,
          patient,
          bloodProduct,
          events: event ? [event] : [],
          prescriber: parseString(row.prescriber),
          indication: parseString(row.indication),
        };
        currentBagNo = bagNo || null;
      } else {
        // 同一记录的其他事件
        const event = parseEvent(row, rowNumber, errors);
        if (event) {
          currentRecord.events?.push(event);
        }

        // 更新患者信息（以第一条为准）
        // 更新处方信息
        if (row.prescriber) {
          currentRecord.prescriber = parseString(row.prescriber);
        }
        if (row.indication) {
          currentRecord.indication = parseString(row.indication);
        }
      }
    }

    // 保存最后一条记录
    if (currentRecord?.events && currentRecord.events.length > 0) {
      try {
        const validated = TransfusionRecordSchema.parse(currentRecord);
        records.push(validated);
      } catch (err) {
        if (err instanceof Error) {
          errors.push({
            rowNumber: rows.length,
            field: 'record',
            message: `记录校验失败: ${err.message}`,
          });
        }
      }
    }

    return {
      total: rows.length,
      successful: records.length,
      failed: rows.length - records.length,
      records,
      errors,
    };
  } catch (err) {
    if (err instanceof Error) {
      return {
        total: 0,
        successful: 0,
        failed: 0,
        records: [],
        errors: [
          {
            rowNumber: 0,
            field: 'file',
            message: `文件读取失败: ${err.message}`,
          },
        ],
      };
    }
    throw err;
  }
}

/**
 * 解析CSV字符串内容（用于测试或内存数据）
 */
export function parseCSVString(content: string): BatchParseResult {
  const errors: ParseError[] = [];
  const records: TransfusionRecord[] = [];

  // 规范化行结尾，并统一每行字段数
  const lines = content.split(/\r?\n/);
  const headerFieldCount = lines[0] ? lines[0].split(',').length : 0;

  const cleanedContent = lines
    .map((line) => {
      const cleanLine = line.replace(/\r$/, '');
      if (!cleanLine.trim()) return cleanLine;

      const fields = cleanLine.split(',');
      while (fields.length > headerFieldCount) {
        fields.pop();
      }
      while (fields.length < headerFieldCount) {
        fields.push('');
      }
      return fields.join(',');
    })
    .join('\n');

  const result = Papa.parse<Record<string, string>>(cleanedContent, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      errors.push({
        rowNumber: err.row || 0,
        field: 'csv',
        message: err.message,
      });
    }
  }

  const rows = result.data;
  let currentRecord: Partial<TransfusionRecord> | null = null;
  let currentBagNo: string | null = null;

  for (let i = 0; i < rows.length; i++) {
    const rowNumber = i + 2;
    const rawRow = rows[i];
    const row = normalizeRow(rawRow);

    const bagNo: string | null = row.bagNo || currentBagNo;

    if (!currentRecord || bagNo !== currentBagNo) {
      if (currentRecord?.events && currentRecord.events.length > 0) {
        try {
          const validated = TransfusionRecordSchema.parse(currentRecord);
          records.push(validated);
        } catch (err) {
          if (err instanceof Error) {
            errors.push({
              rowNumber: rowNumber - (currentRecord.events?.length || 1),
              field: 'record',
              message: `记录校验失败: ${err.message}`,
            });
          }
        }
      }

      const patient = parsePatient(row, rowNumber, errors);
      const bloodProduct = parseBloodProduct(row, rowNumber, errors);
      const event = parseEvent(row, rowNumber, errors);

      currentRecord = {
        recordId: `REC_${Date.now()}_${i}`,
        patient,
        bloodProduct,
        events: event ? [event] : [],
        prescriber: parseString(row.prescriber),
        indication: parseString(row.indication),
      };
      currentBagNo = bagNo || null;
    } else {
      const event = parseEvent(row, rowNumber, errors);
      if (event) {
        currentRecord.events?.push(event);
      }
      if (row.prescriber) {
        currentRecord.prescriber = parseString(row.prescriber);
      }
      if (row.indication) {
        currentRecord.indication = parseString(row.indication);
      }
    }
  }

  if (currentRecord?.events && currentRecord.events.length > 0) {
    try {
      const validated = TransfusionRecordSchema.parse(currentRecord);
      records.push(validated);
    } catch (err) {
      if (err instanceof Error) {
        errors.push({
          rowNumber: rows.length,
          field: 'record',
          message: `记录校验失败: ${err.message}`,
        });
      }
    }
  }

  return {
    total: rows.length,
    successful: records.length,
    failed: rows.length - records.length,
    records,
    errors,
  };
}

/**
 * 主入口：解析输血记录CSV
 */
export async function parseTransfusionCSV(filePath: string): Promise<BatchParseResult> {
  return await parseCSV(filePath);
}

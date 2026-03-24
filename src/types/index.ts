import { z } from 'zod';

// 血型枚举
export const BloodTypeSchema = z.enum(['A', 'B', 'AB', 'O']);
export type BloodType = z.infer<typeof BloodTypeSchema>;

// Rh血型枚举
export const RhTypeSchema = z.enum(['阳性', '阴性', '未知']);
export type RhType = z.infer<typeof RhTypeSchema>;

// 血液成分枚举
export const BloodComponentSchema = z.enum([
  '红细胞',
  '血小板',
  '血浆',
  '全血',
  '冷沉淀',
  '白细胞',
]);
export type BloodComponent = z.infer<typeof BloodComponentSchema>;

// 事件类型枚举
export const EventTypeSchema = z.enum([
  '配血',
  '发血',
  '输血开始',
  '输血结束',
  '输血反应',
  '血液回收',
  '血液报废',
  '标本采集',
  '交叉配血',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

// 输血反应类型枚举
export const TransfusionReactionTypeSchema = z.enum([
  '无反应',
  '发热',
  '过敏',
  '溶血',
  '休克',
  '呼吸困难',
  '皮疹',
  '其他',
]);
export type TransfusionReactionType = z.infer<typeof TransfusionReactionTypeSchema>;

// 风险严重程度枚举
export const RiskSeveritySchema = z.enum(['INFO', 'WARNING', 'CRITICAL']);
export type RiskSeverity = z.infer<typeof RiskSeveritySchema>;

// 血袋号格式校验辅助函数（暂未使用，预留）
function _isValidBloodBagNumber(bagNo: string): boolean {
  // 血袋号通常为字母+数字组合，如 XB12345678
  return /^[A-Z]\w{7,20}$/.test(bagNo);
}

// BloodProduct 血袋信息接口
export interface BloodProduct {
  /** 血袋号 */
  bagNo: string;
  /** 血型 */
  bloodType: BloodType;
  /** Rh血型 */
  rhType: RhType;
  /** 血液成分 */
  component: BloodComponent;
  /** 采血日期 */
  collectedAt: Date;
  /** 有效期 */
  expiredAt: Date;
  /** 血量（单位：ml） */
  volumeMl: number;
}

// BloodProduct Zod schema
export const BloodProductSchema = z
  .object({
    bagNo: z.string().min(1, '血袋号不能为空'),
    bloodType: BloodTypeSchema,
    rhType: RhTypeSchema,
    component: BloodComponentSchema,
    collectedAt: z.date(),
    expiredAt: z.date(),
    volumeMl: z.number().positive('血量必须为正数'),
  })
  .refine((data) => data.expiredAt > data.collectedAt, {
    message: '有效期必须晚于采血日期',
    path: ['expiredAt'],
  });

// Patient 患者信息接口
export interface Patient {
  /** 患者ID */
  patientId: string;
  /** 姓名 */
  name: string;
  /** 科室 */
  department: string;
  /** 床号 */
  bedNo: string;
  /** 诊断 */
  diagnosis?: string;
  /** 体重（kg） */
  weightKg?: number;
}

// Patient Zod schema
export const PatientSchema = z.object({
  patientId: z.string().min(1, '患者ID不能为空'),
  name: z.string().min(1, '患者姓名不能为空'),
  department: z.string().min(1, '科室不能为空'),
  bedNo: z.string().min(1, '床号不能为空'),
  diagnosis: z.string().optional(),
  weightKg: z.number().positive().optional(),
});

// BloodTransfusionEvent 输血事件接口
export interface BloodTransfusionEvent {
  /** 事件类型 */
  eventType: EventType;
  /** 发生时间 */
  occurredAt: Date;
  /** 参与者（如护士姓名、医生工号） */
  participant?: string;
  /** 备注 */
  remark?: string;
  /** 关联血袋号（如适用） */
  relatedBagNo?: string;
  /** 事件持续时间（分钟，如输血时长） */
  durationMinutes?: number;
}

// BloodTransfusionEvent Zod schema
export const BloodTransfusionEventSchema = z.object({
  eventType: EventTypeSchema,
  occurredAt: z.date(),
  participant: z.string().optional(),
  remark: z.string().optional(),
  relatedBagNo: z.string().optional(),
  durationMinutes: z.number().nonnegative().optional(),
});

// TransfusionReaction 输血反应接口
export interface TransfusionReaction {
  /** 反应类型 */
  reactionType: TransfusionReactionType;
  /** 发生时间 */
  occurredAt: Date;
  /** 反应描述 */
  description?: string;
  /** 严重程度 */
  severity: RiskSeverity;
  /** 处置措施 */
  measuresTaken?: string;
}

// TransfusionReaction Zod schema
export const TransfusionReactionSchema = z.object({
  reactionType: TransfusionReactionTypeSchema,
  occurredAt: z.date(),
  description: z.string().optional(),
  severity: RiskSeveritySchema,
  measuresTaken: z.string().optional(),
});

// TransfusionRecord 完整输血记录接口
export interface TransfusionRecord {
  /** 记录ID（可由系统生成） */
  recordId: string;
  /** 患者信息 */
  patient: Patient;
  /** 血液产品信息 */
  bloodProduct: BloodProduct;
  /** 事件时间线 */
  events: BloodTransfusionEvent[];
  /** 输血反应（如有） */
  reaction?: TransfusionReaction;
  /** 开嘱医生 */
  prescriber?: string;
  /** 审核输血技师 */
  bloodTechnician?: string;
  /** 输血目的/适应症 */
  indication?: string;
}

// TransfusionRecord Zod schema
export const TransfusionRecordSchema = z.object({
  recordId: z.string().min(1, '记录ID不能为空'),
  patient: PatientSchema,
  bloodProduct: BloodProductSchema,
  events: z.array(BloodTransfusionEventSchema).min(1, '至少需要一个输血事件'),
  reaction: TransfusionReactionSchema.optional(),
  prescriber: z.string().optional(),
  bloodTechnician: z.string().optional(),
  indication: z.string().optional(),
});

// RawTransfusionRow CSV原始行数据（解析后、未校验）
export type RawTransfusionRow = Record<string, string | undefined>;

// ValidationError 单个字段校验错误
export interface ValidationError {
  field: string;
  message: string;
  rowNumber?: number;
}

// ValidationResult 单条记录校验结果
export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  data?: TransfusionRecord;
}

// BatchValidationResult 批量校验结果
export interface BatchValidationResult {
  total: number;
  valid: number;
  invalid: number;
  results: ValidationResult[];
}

// RiskType 风险类型枚举
export const RiskTypeSchema = z.enum([
  '超时未输注',
  '血袋过期',
  '连续输注时间异常',
  '反应记录缺失',
  '事件时间冲突',
  '剂量异常',
  '血型不合',
  '标本延迟',
]);
export type RiskType = z.infer<typeof RiskTypeSchema>;

// RiskFinding 风险发现
export interface RiskFinding {
  /** 风险类型 */
  riskType: RiskType;
  /** 严重程度 */
  severity: RiskSeverity;
  /** 描述 */
  description: string;
  /** 建议 */
  suggestion: string;
  /** 关联事件 */
  relatedEvent?: BloodTransfusionEvent;
  /** 关联血袋 */
  relatedBagNo?: string;
}

// NarrativeContext 叙事生成上下文
export interface NarrativeContext {
  record: TransfusionRecord;
  timeline: BloodTransfusionEvent[];
  risks: RiskFinding[];
  metadata: {
    generatedAt: Date;
    generatorVersion: string;
  };
}

// ReportMetadata 报告元数据
export interface ReportMetadata {
  recordId: string;
  generatedAt: Date;
  patientName: string;
  patientId: string;
  bagNo: string;
  bloodType: string;
}

// ReportData 完整报告数据
export interface ReportData {
  story: string;
  timeline: BloodTransfusionEvent[];
  risks: RiskFinding[];
  metadata: ReportMetadata;
}

// LLMConfig LLM配置接口
export interface LLMConfig {
  model: string;
  apiKey: string;
  baseURL?: string;
  temperature?: number;
  maxTokens?: number;
}

// CLIOptions CLI选项接口
export interface CLIOptions {
  input: string;
  output?: string;
  model?: string;
  apiKey?: string;
  verbose?: boolean;
  format?: 'markdown' | 'json';
}

// 导出所有 schemas（用于 CSV 解析时的字段映射）
export const CSV_FIELD_MAPPINGS = {
  // 血袋信息
  bagNo: ['血袋号', '血袋编号', 'BAG_NO', 'bag_no'],
  bloodType: ['血型', 'ABO', 'BLOOD_TYPE'],
  rhType: ['Rh', 'Rh血型', 'RH_TYPE'],
  component: ['血液成分', '成分', 'COMPONENT'],
  collectedAt: ['采血日期', '采集日期', 'COLLECTED_AT'],
  expiredAt: ['有效期', '失效日期', 'EXPIRED_AT'],
  volumeMl: ['血量', '容量', 'VOLUME_ML'],

  // 患者信息
  patientId: ['患者ID', '患者编号', 'PATIENT_ID'],
  patientName: ['患者姓名', '姓名', 'NAME'],
  department: ['科室', '病区', 'DEPARTMENT'],
  bedNo: ['床号', '床位', 'BED_NO'],
  diagnosis: ['诊断', '临床诊断', 'DIAGNOSIS'],
  weightKg: ['体重', 'WEIGHT'],

  // 事件信息
  eventType: ['事件类型', '事件', 'EVENT_TYPE'],
  occurredAt: ['发生时间', '时间', 'OCCURRED_AT'],
  participant: ['参与者', '执行人', 'PARTICIPANT'],
  remark: ['备注', '说明', 'REMARK'],
  durationMinutes: ['持续时间', '时长', 'DURATION'],

  // 反应信息
  reactionType: ['反应类型', 'REACTION_TYPE'],
  reactionSeverity: ['反应严重程度', 'REACTION_SEVERITY'],

  // 处方信息
  prescriber: ['开嘱医生', '医生', 'PRESCRIBER'],
  indication: ['输血目的', '适应症', 'INDICATION'],
} as const;

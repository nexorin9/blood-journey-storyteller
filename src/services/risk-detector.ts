/**
 * 风险检测模块
 * 基于时间线数据，检测输血过程中的潜在风险
 */

import type {
  RiskFinding,
  RiskSeverity,
  BloodTransfusionEvent,
  TransfusionRecord,
  RiskType,
  EventType,
} from '../types/index.js';
import type { TimelineResult } from './timeline-builder.js';

/**
 * 风险检测规则配置
 */
const RISK_RULES = {
  /** 配血到发血超时阈值（分钟） */
  CROSS_MATCH_TO_ISSUE_TIMEOUT: 30,
  /** 发血到输血开始超时阈值（分钟） */
  ISSUE_TO_TRANSFUSION_START_TIMEOUT: 30,
  /** 输血最长持续时间（分钟） */
  TRANSFUSION_MAX_DURATION: 300,
  /** 输血最短持续时间（分钟） */
  TRANSFUSION_MIN_DURATION: 30,
  /** 血袋有效期预警（小时前） */
  EXPIRY_WARNING_HOURS: 24,
  /** 血袋超长待用预警（小时） */
  LONG_WAIT_WARNING_HOURS: 20,
};

/**
 * 风险类型到严重程度的映射
 */
const RISK_SEVERITY_MAP: Record<RiskType, RiskSeverity> = {
  超时未输注: 'WARNING',
  血袋过期: 'CRITICAL',
  连续输注时间异常: 'WARNING',
  反应记录缺失: 'INFO',
  事件时间冲突: 'CRITICAL',
  剂量异常: 'WARNING',
  血型不合: 'CRITICAL',
  标本延迟: 'WARNING',
};

/**
 * 根据风险类型获取严重程度
 */
function getRiskSeverity(riskType: RiskType): RiskSeverity {
  return RISK_SEVERITY_MAP[riskType] || 'INFO';
}

/**
 * 格式化分钟为可读字符串
 */
function formatMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${Math.round(minutes)} 分钟`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return mins === 0 ? `${hours} 小时` : `${hours} 小时 ${mins} 分钟`;
}

/**
 * 检测超时未输注风险
 */
function detectTimeoutRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];

  // 按时间排序事件
  const sortedEvents = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  for (let i = 0; i < sortedEvents.length - 1; i++) {
    const currentEvent = sortedEvents[i];
    const nextEvent = sortedEvents[i + 1];

    const gapMinutes =
      (nextEvent.occurredAt.getTime() - currentEvent.occurredAt.getTime()) / (1000 * 60);

    // 配血到发血超时
    if (
      currentEvent.eventType === '配血' &&
      nextEvent.eventType === '发血' &&
      gapMinutes > RISK_RULES.CROSS_MATCH_TO_ISSUE_TIMEOUT
    ) {
      risks.push({
        riskType: '超时未输注',
        severity: getRiskSeverity('超时未输注'),
        description: `从配血到发血超过 ${formatMinutes(gapMinutes)}，超过建议的 ${RISK_RULES.CROSS_MATCH_TO_ISSUE_TIMEOUT} 分钟`,
        suggestion: '建议核查配血流程，确认血液是否及时发放。如因患者原因延迟，应有相关记录说明',
        relatedEvent: currentEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }

    // 发血到输血开始超时
    if (
      currentEvent.eventType === '发血' &&
      nextEvent.eventType === '输血开始' &&
      gapMinutes > RISK_RULES.ISSUE_TO_TRANSFUSION_START_TIMEOUT
    ) {
      risks.push({
        riskType: '超时未输注',
        severity: getRiskSeverity('超时未输注'),
        description: `从发血到输血开始超过 ${formatMinutes(gapMinutes)}，超过建议的 ${RISK_RULES.ISSUE_TO_TRANSFUSION_START_TIMEOUT} 分钟`,
        suggestion: '血液从发血到输注应有时间限制，超过后可能影响血液质量。建议核查延迟原因',
        relatedEvent: nextEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }
  }

  return risks;
}

/**
 * 检测血袋过期风险
 */
function detectExpiryRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];
  const { bloodProduct } = record;
  const now = new Date();

  // 检查血液是否已过期
  if (bloodProduct.expiredAt < now) {
    risks.push({
      riskType: '血袋过期',
      severity: getRiskSeverity('血袋过期'),
      description: `血袋 ${bloodProduct.bagNo} 已过期，有效期至 ${bloodProduct.expiredAt.toLocaleString('zh-CN')}`,
      suggestion: '立即停止使用该血袋，按报废流程处理，并检查血库管理环节是否存在问题',
      relatedBagNo: bloodProduct.bagNo,
    });
  } else {
    // 检查是否即将过期（在有效期内但接近过期）
    const hoursToExpiry = (bloodProduct.expiredAt.getTime() - now.getTime()) / (1000 * 60 * 60);
    if (hoursToExpiry > 0 && hoursToExpiry <= RISK_RULES.EXPIRY_WARNING_HOURS) {
      risks.push({
        riskType: '血袋过期',
        severity: 'WARNING',
        description: `血袋 ${bloodProduct.bagNo} 将在 ${formatMinutes(hoursToExpiry * 60)} 后过期`,
        suggestion: '注意血液有效期限，尽快安排输注或按相关规定处理',
        relatedBagNo: bloodProduct.bagNo,
      });
    }
  }

  // 检查发血事件是否在有效期前足够时间
  const issueEvent = events.find((e) => e.eventType === '发血');
  if (issueEvent) {
    const hoursFromIssueToExpiry =
      (bloodProduct.expiredAt.getTime() - issueEvent.occurredAt.getTime()) / (1000 * 60 * 60);
    if (hoursFromIssueToExpiry < 0) {
      risks.push({
        riskType: '血袋过期',
        severity: getRiskSeverity('血袋过期'),
        description: `发血时血袋 ${bloodProduct.bagNo} 已过期，发血时间: ${issueEvent.occurredAt.toLocaleString('zh-CN')}`,
        suggestion: '这是一项严重的安全风险，应立即启动输血安全事件调查',
        relatedEvent: issueEvent,
        relatedBagNo: bloodProduct.bagNo,
      });
    } else if (hoursFromIssueToExpiry < 6) {
      risks.push({
        riskType: '血袋过期',
        severity: 'WARNING',
        description: `血袋 ${bloodProduct.bagNo} 发血时距离过期仅剩 ${formatMinutes(hoursFromIssueToExpiry * 60)}`,
        suggestion: '发血时应检查剩余有效期，确保有足够时间完成输注',
        relatedEvent: issueEvent,
        relatedBagNo: bloodProduct.bagNo,
      });
    }
  }

  return risks;
}

/**
 * 检测输注时间异常风险
 */
function detectDurationRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];

  const startEvent = events.find((e) => e.eventType === '输血开始');
  const endEvent = events.find((e) => e.eventType === '输血结束');

  if (startEvent && endEvent) {
    const durationMinutes =
      (endEvent.occurredAt.getTime() - startEvent.occurredAt.getTime()) / (1000 * 60);

    if (durationMinutes > RISK_RULES.TRANSFUSION_MAX_DURATION) {
      risks.push({
        riskType: '连续输注时间异常',
        severity: getRiskSeverity('连续输注时间异常'),
        description: `输血持续 ${formatMinutes(durationMinutes)}，超过建议的最大输注时间 ${formatMinutes(RISK_RULES.TRANSFUSION_MAX_DURATION)}`,
        suggestion: '过长的输注时间可能影响血液质量或患者安全，建议核查输注过程记录',
        relatedEvent: endEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }

    if (durationMinutes < RISK_RULES.TRANSFUSION_MIN_DURATION && durationMinutes > 0) {
      risks.push({
        riskType: '连续输注时间异常',
        severity: getRiskSeverity('连续输注时间异常'),
        description: `输血仅持续 ${formatMinutes(durationMinutes)}，低于正常输注时间 ${formatMinutes(RISK_RULES.TRANSFUSION_MIN_DURATION)}`,
        suggestion: '过短的输注时间需要确认是否完成了预定输注量，或是否存在输注中断',
        relatedEvent: startEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }
  }

  return risks;
}

/**
 * 检测反应记录缺失风险
 */
function detectReactionMissingRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];

  // 如果有输血结束但没有反应记录
  const hasTransfusionEnd = events.some((e) => e.eventType === '输血结束');
  const hasReaction = events.some((e) => e.eventType === '输血反应') || record.reaction;

  if (hasTransfusionEnd && !hasReaction) {
    risks.push({
      riskType: '反应记录缺失',
      severity: getRiskSeverity('反应记录缺失'),
      description: `输血已完成但无输血反应记录，缺少必要的输血后监测记录`,
      suggestion:
        '根据《临床输血技术规范》，输血后应进行反应监测并记录。如确实无反应，请在备注中说明"输血后无不良反应"',
      relatedBagNo: record.bloodProduct.bagNo,
    });
  }

  return risks;
}

/**
 * 检测事件时间冲突（时间悖论）
 */
function detectTimeConflictRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];

  // 检查同一血袋的事件时间是否合理
  const sortedEvents = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  for (let i = 0; i < sortedEvents.length - 1; i++) {
    const currentEvent = sortedEvents[i];
    const nextEvent = sortedEvents[i + 1];

    // 下一个事件时间不能早于当前事件
    if (nextEvent.occurredAt < currentEvent.occurredAt) {
      risks.push({
        riskType: '事件时间冲突',
        severity: getRiskSeverity('事件时间冲突'),
        description: `事件时间悖论：${currentEvent.eventType} (${currentEvent.occurredAt.toLocaleString('zh-CN')}) 发生在 ${nextEvent.eventType} (${nextEvent.occurredAt.toLocaleString('zh-CN')}) 之后`,
        suggestion: '请核查事件时间记录，确保时间顺序正确',
        relatedEvent: nextEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }

    // 检查事件间隙是否为负（同一时刻发生的不合理事件）
    const gapMinutes =
      (nextEvent.occurredAt.getTime() - currentEvent.occurredAt.getTime()) / (1000 * 60);

    // 某些事件之间需要合理的时间间隔
    const unreasonableSequences: Array<[EventType, EventType]> = [
      ['发血', '配血'], // 不能先发血后配血
      ['输血结束', '输血开始'], // 不能先结束再开始
    ];

    for (const [first, second] of unreasonableSequences) {
      if (
        currentEvent.eventType === first &&
        nextEvent.eventType === second &&
        gapMinutes < 1 // 几乎同时
      ) {
        risks.push({
          riskType: '事件时间冲突',
          severity: getRiskSeverity('事件时间冲突'),
          description: `${second} 事件发生在 ${first} 事件之后仅 ${formatMinutes(gapMinutes)}，这在业务逻辑上不合理`,
          suggestion: '请核查事件时间顺序是否正确录入',
          relatedEvent: nextEvent,
          relatedBagNo: record.bloodProduct.bagNo,
        });
      }
    }
  }

  return risks;
}

/**
 * 检测剂量异常风险
 */
function detectVolumeAnomalyRisks(record: TransfusionRecord): RiskFinding[] {
  const risks: RiskFinding[] = [];
  const { bloodProduct, patient } = record;

  // 成年人一般每次输注红细胞不超过 4 单位（约 800ml）
  // 血小板每次 1-2 单位
  // 血浆每次 100-300ml
  const volumeRules: Record<string, { min: number; max: number; unit: string }> = {
    红细胞: { min: 100, max: 800, unit: 'ml' },
    血小板: { min: 100, max: 400, unit: 'ml' },
    血浆: { min: 50, max: 500, unit: 'ml' },
    全血: { min: 200, max: 1000, unit: 'ml' },
    冷沉淀: { min: 50, max: 200, unit: 'ml' },
    白细胞: { min: 100, max: 500, unit: 'ml' },
  };

  const rule = volumeRules[bloodProduct.component];
  if (rule) {
    if (bloodProduct.volumeMl > rule.max) {
      risks.push({
        riskType: '剂量异常',
        severity: getRiskSeverity('剂量异常'),
        description: `${bloodProduct.component} 剂量 ${bloodProduct.volumeMl}ml 超过常规最大量 ${rule.max}ml`,
        suggestion: '请核查输血医嘱，确保剂量合理。如为大剂量输血，应有特殊审批记录',
        relatedBagNo: bloodProduct.bagNo,
      });
    } else if (bloodProduct.volumeMl < rule.min) {
      risks.push({
        riskType: '剂量异常',
        severity: getRiskSeverity('剂量异常'),
        description: `${bloodProduct.component} 剂量 ${bloodProduct.volumeMl}ml 低于常规最小量 ${rule.min}ml`,
        suggestion: '请核查输血医嘱，确认剂量是否符合治疗需求',
        relatedBagNo: bloodProduct.bagNo,
      });
    }
  }

  // 根据患者体重计算合理剂量范围（如果有体重信息）
  if (patient.weightKg) {
    const maxDoseByWeight = patient.weightKg * 15; // 一般不超过 15ml/kg
    if (bloodProduct.volumeMl > maxDoseByWeight) {
      risks.push({
        riskType: '剂量异常',
        severity: getRiskSeverity('剂量异常'),
        description: `按患者体重 ${patient.weightKg}kg 计算，最大剂量不宜超过 ${maxDoseByWeight}ml，实际剂量 ${bloodProduct.volumeMl}ml 偏大`,
        suggestion: '请根据患者体重确认输血剂量是否合理',
        relatedBagNo: bloodProduct.bagNo,
      });
    }
  }

  return risks;
}

/**
 * 检测血型不合风险（基于ABO和Rh血型规则）
 */
function detectBloodTypeMismatchRisks(record: TransfusionRecord): RiskFinding[] {
  const risks: RiskFinding[] = [];
  const { bloodProduct, patient: _patient } = record;

  // 由于Patient接口目前没有bloodType字段，这里只能做基础Rh检查
  // 未来如果Patient添加bloodType，可以进行完整的ABO不合检测

  // 检查Rh兼容性（如果有信息）
  if (bloodProduct.rhType === '阴性') {
    // Rh阴性血输给Rh阴性患者是最安全的
    // 这里可以做警告提示Rh阴性血的特殊管理要求
    risks.push({
      riskType: '血型不合',
      severity: 'INFO', // 信息级别，因为Rh阴性血输给Rh阳性患者在紧急情况下是可接受的
      description: `Rh阴性 ${bloodProduct.component} 需要特殊管理，输注前应再次确认患者Rh血型`,
      suggestion: 'Rh阴性血液应优先输注给Rh阴性患者，如需输给Rh阳性患者应有主治医师审批',
      relatedBagNo: bloodProduct.bagNo,
    });
  }

  return risks;
}

/**
 * 检测标本延迟风险
 */
function detectSpecimenDelayRisks(
  events: BloodTransfusionEvent[],
  record: TransfusionRecord
): RiskFinding[] {
  const risks: RiskFinding[] = [];

  const specimenEvent = events.find((e) => e.eventType === '标本采集');
  const crossMatchEvent = events.find((e) => e.eventType === '交叉配血');
  const issueEvent = events.find((e) => e.eventType === '发血');

  // 标本采集到交叉配血应在合理时间内（建议24小时内）
  if (specimenEvent && crossMatchEvent) {
    const delayHours =
      (crossMatchEvent.occurredAt.getTime() - specimenEvent.occurredAt.getTime()) /
      (1000 * 60 * 60);

    if (delayHours > 24) {
      risks.push({
        riskType: '标本延迟',
        severity: getRiskSeverity('标本延迟'),
        description: `标本采集到交叉配血间隔 ${Math.round(delayHours)} 小时，超过建议的 24 小时`,
        suggestion: '血液标本应在24小时内完成交叉配血，超过后应重新采集标本',
        relatedEvent: crossMatchEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }
  }

  // 交叉配血到发血应在合理时间内（建议30分钟内）
  if (crossMatchEvent && issueEvent) {
    const delayMinutes =
      (issueEvent.occurredAt.getTime() - crossMatchEvent.occurredAt.getTime()) / (1000 * 60);

    if (delayMinutes > 120) {
      // 超过2小时需要关注
      risks.push({
        riskType: '标本延迟',
        severity: getRiskSeverity('标本延迟'),
        description: `交叉配血到发血间隔 ${formatMinutes(delayMinutes)}，建议尽快发血`,
        suggestion: '交叉配血后应尽快完成发血流程，延迟可能影响血液质量或增加差错风险',
        relatedEvent: issueEvent,
        relatedBagNo: record.bloodProduct.bagNo,
      });
    }
  }

  return risks;
}

/**
 * 基于TimelineResult进行完整风险检测
 */
export function detectRisks(timeline: TimelineResult, record: TransfusionRecord): RiskFinding[] {
  const allRisks: RiskFinding[] = [];

  // 执行各类风险检测
  allRisks.push(...detectTimeoutRisks(timeline.events, record));
  allRisks.push(...detectExpiryRisks(timeline.events, record));
  allRisks.push(...detectDurationRisks(timeline.events, record));
  allRisks.push(...detectReactionMissingRisks(timeline.events, record));
  allRisks.push(...detectTimeConflictRisks(timeline.events, record));
  allRisks.push(...detectVolumeAnomalyRisks(record));
  allRisks.push(...detectBloodTypeMismatchRisks(record));
  allRisks.push(...detectSpecimenDelayRisks(timeline.events, record));

  return allRisks;
}

/**
 * 对多条记录进行风险检测
 */
export function detectAllRisks(
  timelines: TimelineResult[],
  records: TransfusionRecord[]
): Map<string, RiskFinding[]> {
  const risksMap = new Map<string, RiskFinding[]>();

  for (let i = 0; i < timelines.length; i++) {
    const timeline = timelines[i];
    const record = records[i];
    const risks = detectRisks(timeline, record);
    risksMap.set(record.recordId, risks);
  }

  return risksMap;
}

/**
 * 生成风险摘要报告
 */
export function generateRiskSummary(risks: RiskFinding[]): string {
  if (risks.length === 0) {
    return '✅ 未检测到明显风险';
  }

  const lines: string[] = [];
  const criticalCount = risks.filter((r) => r.severity === 'CRITICAL').length;
  const warningCount = risks.filter((r) => r.severity === 'WARNING').length;
  const infoCount = risks.filter((r) => r.severity === 'INFO').length;

  lines.push(`⚠️  共检测到 ${risks.length} 项风险：`);
  if (criticalCount > 0) {
    lines.push(`🔴 严重风险: ${criticalCount} 项`);
  }
  if (warningCount > 0) {
    lines.push(`🟡 警告风险: ${warningCount} 项`);
  }
  if (infoCount > 0) {
    lines.push(`🔵 提示信息: ${infoCount} 项`);
  }

  lines.push('');
  lines.push('---');
  lines.push('');

  // 按严重程度分组输出
  const sortedRisks = [...risks].sort((a, b) => {
    const severityOrder = { CRITICAL: 0, WARNING: 1, INFO: 2 };
    return severityOrder[a.severity] - severityOrder[b.severity];
  });

  for (const risk of sortedRisks) {
    const emoji = risk.severity === 'CRITICAL' ? '🔴' : risk.severity === 'WARNING' ? '🟡' : '🔵';
    lines.push(`${emoji} [${risk.severity}] ${risk.riskType}`);
    lines.push(`   ${risk.description}`);
    lines.push(`   💡 建议: ${risk.suggestion}`);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * 按严重程度统计风险
 */
export function countRisksBySeverity(risks: RiskFinding[]): Record<RiskSeverity, number> {
  return {
    CRITICAL: risks.filter((r) => r.severity === 'CRITICAL').length,
    WARNING: risks.filter((r) => r.severity === 'WARNING').length,
    INFO: risks.filter((r) => r.severity === 'INFO').length,
  };
}

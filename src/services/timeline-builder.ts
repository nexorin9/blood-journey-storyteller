/**
 * 事件时间线构建器
 * 将校验后的输血记录转换为带时间戳的事件序列，构建统一的时间线模型
 */

import type { BloodTransfusionEvent, TransfusionRecord } from '../types/index.js';

/**
 * 时间线节点，包含事件及其标记信息
 */
export interface TimelineNode {
  /** 事件 */
  event: BloodTransfusionEvent;
  /** 是否为关键节点 */
  isKeyNode: boolean;
  /** 节点标记类型 */
  flags: TimelineFlag[];
  /** 距离上一节点的分钟数 */
  gapFromPrevious?: number;
}

/**
 * 时间线标记类型
 */
export type TimelineFlag =
  | 'KEY_NODE' // 关键节点
  | 'START' // 流程起点
  | 'END' // 流程终点
  | 'TRANSFUSION_START' // 开始输血
  | 'TRANSFUSION_END' // 输血结束
  | 'REACTION' // 反应发生
  | 'TIMEOUT' // 超时告警
  | 'EXPIRY_APPROACHING' // 即将过期
  | 'GAP_ANOMALY' // 时间间隙异常
  | 'FIRST_EVENT' // 同一血袋的首个事件
  | 'LAST_EVENT'; // 同一血袋的最后一个事件

/**
 * 时间线构建结果
 */
export interface TimelineResult {
  /** 时间线节点列表 */
  nodes: TimelineNode[];
  /** 所有事件（扁平列表） */
  events: BloodTransfusionEvent[];
  /** 流程总时长（分钟） */
  totalDurationMinutes: number;
  /** 首事件时间 */
  firstEventTime: Date;
  /** 末事件时间 */
  lastEventTime: Date;
}

/**
 * 时间间隙阈值配置（分钟）
 */
const GAP_THRESHOLDS = {
  /** 配血到发血：建议在30分钟内 */
  CROSS_MATCH_TO_ISSUE: 30,
  /** 发血到输血开始：建议在30分钟内 */
  ISSUE_TO_TRANSFUSION_START: 30,
  /** 输血开始到结束：常规输血2-4小时 */
  TRANSFUSION_DURATION_MIN: 30,
  TRANSFUSION_DURATION_MAX: 300,
  /** 任意相邻事件超过此值告警 */
  GENERAL_GAP_ALERT: 120,
};

/**
 * 判断是否为关键事件类型
 */
function isKeyEventType(eventType: string): boolean {
  return ['配血', '发血', '输血开始', '输血结束', '输血反应', '血液报废'].includes(eventType);
}

/**
 * 获取事件的标记
 */
function getEventFlags(
  event: BloodTransfusionEvent,
  index: number,
  totalEvents: number,
  isFirstOfBag: boolean,
  isLastOfBag: boolean
): TimelineFlag[] {
  const flags: TimelineFlag[] = [];

  if (isKeyEventType(event.eventType)) {
    flags.push('KEY_NODE');
  }

  if (isFirstOfBag && index === 0) {
    flags.push('FIRST_EVENT', 'START');
  }

  if (isLastOfBag && index === totalEvents - 1) {
    flags.push('LAST_EVENT');
  }

  switch (event.eventType) {
    case '输血开始':
      flags.push('TRANSFUSION_START');
      break;
    case '输血结束':
      flags.push('TRANSFUSION_END', 'END');
      break;
    case '输血反应':
      flags.push('REACTION');
      break;
    case '血液报废':
      flags.push('TIMEOUT');
      break;
  }

  return flags;
}

/**
 * 检测时间间隙异常
 */
function detectGapAnomaly(
  currentEvent: BloodTransfusionEvent,
  previousEvent: BloodTransfusionEvent | null,
  gapMinutes: number | undefined
): TimelineFlag | null {
  if (!previousEvent || gapMinutes === undefined) return null;

  const currentType = currentEvent.eventType;
  const previousType = previousEvent.eventType;

  // 配血到发血超阈值
  if (
    previousType === '配血' &&
    currentType === '发血' &&
    gapMinutes > GAP_THRESHOLDS.CROSS_MATCH_TO_ISSUE
  ) {
    return 'GAP_ANOMALY';
  }

  // 发血到输血开始超阈值
  if (
    previousType === '发血' &&
    currentType === '输血开始' &&
    gapMinutes > GAP_THRESHOLDS.ISSUE_TO_TRANSFUSION_START
  ) {
    return 'GAP_ANOMALY';
  }

  // 一般间隙超阈值
  if (gapMinutes > GAP_THRESHOLDS.GENERAL_GAP_ALERT) {
    return 'GAP_ANOMALY';
  }

  return null;
}

/**
 * 检测输血时长异常
 */
function detectTransfusionDurationAnomaly(
  events: BloodTransfusionEvent[]
): { startIndex: number; endIndex: number; durationMinutes: number } | null {
  const startIndex = events.findIndex((e) => e.eventType === '输血开始');
  const endIndex = events.findIndex((e) => e.eventType === '输血结束');

  if (startIndex === -1 || endIndex === -1 || endIndex <= startIndex) {
    return null;
  }

  const startEvent = events[startIndex];
  const endEvent = events[endIndex];
  const durationMinutes =
    (endEvent.occurredAt.getTime() - startEvent.occurredAt.getTime()) / (1000 * 60);

  if (
    durationMinutes < GAP_THRESHOLDS.TRANSFUSION_DURATION_MIN ||
    durationMinutes > GAP_THRESHOLDS.TRANSFUSION_DURATION_MAX
  ) {
    return { startIndex, endIndex, durationMinutes };
  }

  return null;
}

/**
 * 构建单条记录的时间线
 */
export function buildTimeline(record: TransfusionRecord): TimelineResult {
  // 获取事件列表并确保按时间排序
  const events = [...record.events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  if (events.length === 0) {
    return {
      nodes: [],
      events: [],
      totalDurationMinutes: 0,
      firstEventTime: new Date(),
      lastEventTime: new Date(),
    };
  }

  const nodes: TimelineNode[] = [];
  let previousEvent: BloodTransfusionEvent | null = null;

  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    const isFirstOfBag = i === 0;
    const isLastOfBag = i === events.length - 1;

    // 计算与上一事件的时间差
    let gapFromPrevious: number | undefined;
    if (previousEvent) {
      gapFromPrevious =
        (event.occurredAt.getTime() - previousEvent.occurredAt.getTime()) / (1000 * 60);
    }

    // 获取事件标记
    const flags = getEventFlags(event, i, events.length, isFirstOfBag, isLastOfBag);

    // 检测间隙异常
    const gapFlag = detectGapAnomaly(event, previousEvent, gapFromPrevious);
    if (gapFlag) {
      flags.push(gapFlag);
    }

    // 检测输血时长异常
    const durationAnomaly = detectTransfusionDurationAnomaly(events);
    if (durationAnomaly && (i === durationAnomaly.startIndex || i === durationAnomaly.endIndex)) {
      if (!flags.includes('KEY_NODE')) {
        flags.push('KEY_NODE');
      }
      flags.push('TIMEOUT');
    }

    // 检查是否即将过期（在输血开始前24小时内）
    if (event.eventType === '发血') {
      const transfusionStart = events.find((e) => e.eventType === '输血开始');
      if (transfusionStart) {
        const hoursToTransfusion =
          (transfusionStart.occurredAt.getTime() - event.occurredAt.getTime()) / (1000 * 60 * 60);
        if (hoursToTransfusion > 20) {
          // 超过20小时才发血，可能有问题
          flags.push('EXPIRY_APPROACHING');
        }
      }
    }

    nodes.push({
      event,
      isKeyNode: flags.includes('KEY_NODE'),
      flags,
      gapFromPrevious,
    });

    previousEvent = event;
  }

  const firstEventTime = events[0].occurredAt;
  const lastEventTime = events[events.length - 1].occurredAt;
  const totalDurationMinutes = (lastEventTime.getTime() - firstEventTime.getTime()) / (1000 * 60);

  return {
    nodes,
    events,
    totalDurationMinutes,
    firstEventTime,
    lastEventTime,
  };
}

/**
 * 为主程序构建时间线
 * @param records 校验后的输血记录数组
 * @returns 所有记录的时间线结果
 */
export function buildTransfusionTimeline(records: TransfusionRecord[]): TimelineResult[] {
  return records.map((record) => buildTimeline(record));
}

/**
 * 生成时间线摘要文本
 */
export function generateTimelineSummary(result: TimelineResult): string {
  const lines: string[] = [];

  lines.push(`📍 共 ${result.events.length} 个事件`);
  lines.push(`⏱️  总时长: ${formatDuration(result.totalDurationMinutes)}`);
  lines.push(
    `🗓️  时间范围: ${result.firstEventTime.toLocaleString('zh-CN')} ~ ${result.lastEventTime.toLocaleString('zh-CN')}`
  );

  const keyNodes = result.nodes.filter((n) => n.isKeyNode);
  if (keyNodes.length > 0) {
    lines.push(`✨ 关键节点: ${keyNodes.length} 个`);
  }

  const anomalyNodes = result.nodes.filter(
    (n) => n.flags.includes('GAP_ANOMALY') || n.flags.includes('TIMEOUT')
  );
  if (anomalyNodes.length > 0) {
    lines.push(`⚠️  异常节点: ${anomalyNodes.length} 个`);
  }

  return lines.join('\n');
}

/**
 * 格式化时长
 */
function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${Math.round(minutes)} 分钟`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (mins === 0) {
    return `${hours} 小时`;
  }
  return `${hours} 小时 ${mins} 分钟`;
}

/**
 * Markdown 报告生成器
 * 将血液叙事、时间线摘要、风险报告整合为完整的 Markdown 报告
 */

import { writeFile, mkdir } from 'fs/promises';
import { dirname } from 'path';
import chalk from 'chalk';
import type { RiskFinding, ReportMetadata } from '../types/index.js';
import type { TimelineResult } from './timeline-builder.js';

/**
 * 完整报告数据接口（扩展 types 中的 ReportData）
 */
export interface CompleteReportData {
  /** 叙事文本 */
  story: string;
  /** 血液档案卡片（Markdown） */
  bloodCard: string;
  /** 风险汇总卡片（Markdown） */
  riskCard: string;
  /** 时间线结果 */
  timelineResult: TimelineResult;
  /** 风险列表 */
  risks: RiskFinding[];
  /** 报告元数据 */
  metadata: ReportMetadata;
  /** 输血目的/适应症 */
  indication?: string;
  /** 开嘱医生 */
  prescriber?: string;
}

/**
 * 控制台输出选项
 */
export interface ConsoleOutputOptions {
  /** 是否启用彩色输出 */
  color?: boolean;
  /** 是否显示详细日志 */
  verbose?: boolean;
}

/**
 * 报告生成器类
 */
export class ReportGenerator {
  private options: ConsoleOutputOptions;

  constructor(options?: ConsoleOutputOptions) {
    this.options = options || { color: true, verbose: false };
  }

  /**
   * 生成 Markdown 格式报告
   */
  generateMarkdownReport(data: CompleteReportData): string {
    const sections: string[] = [];

    // 1. 报告头部
    sections.push(this.generateHeader(data.metadata));

    // 2. 血液档案卡片
    sections.push(data.bloodCard);

    // 3. 时间线
    sections.push(this.generateTimelineSection(data.timelineResult));

    // 4. 风险汇总卡片
    sections.push(data.riskCard);

    // 5. 完整叙事
    sections.push(this.generateStorySection(data.story));

    // 6. 报告尾部
    sections.push(this.generateFooter(data.metadata));

    return sections.filter((s) => s.length > 0).join('\n\n');
  }

  /**
   * 生成报告头部
   */
  private generateHeader(metadata: ReportMetadata): string {
    const generatedAt = metadata.generatedAt.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    return `# 🩸 输血记录叙事报告

**患者**: ${metadata.patientName} (${metadata.patientId}) | **血袋**: ${metadata.bagNo} | **血型**: ${metadata.bloodType}
*报告生成时间: ${generatedAt}*
`;
  }

  /**
   * 生成时间线章节
   */
  private generateTimelineSection(timelineResult: TimelineResult): string {
    const lines: string[] = ['## 📋 输血时间线\n'];

    // 摘要行
    const duration = this.formatDuration(timelineResult.totalDurationMinutes);
    const timeRange = `${timelineResult.firstEventTime.toLocaleString('zh-CN')} ~ ${timelineResult.lastEventTime.toLocaleString('zh-CN')}`;

    lines.push(
      `**时长**: ${duration} | **事件数**: ${timelineResult.events.length} | **时间范围**: ${timeRange}\n`
    );

    // 时间线可视化
    lines.push('```');
    for (const node of timelineResult.nodes) {
      const event = node.event;
      const time = event.occurredAt.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const eventIcon = this.getEventIcon(event.eventType);
      const flagEmojis = node.flags
        .filter((f) => !['KEY_NODE', 'FIRST_EVENT', 'LAST_EVENT'].includes(f))
        .map((f) => this.getFlagEmoji(f))
        .join('');

      let line = `${time} ${eventIcon} ${event.eventType}`;
      if (node.gapFromPrevious && node.gapFromPrevious > 0) {
        line += ` (距上一步 ${Math.round(node.gapFromPrevious)} 分钟)`;
      }
      if (flagEmojis) {
        line += ` ${flagEmojis}`;
      }
      if (event.participant) {
        line += ` [${event.participant}]`;
      }
      lines.push(line);
    }
    lines.push('```');

    return lines.join('\n');
  }

  /**
   * 生成叙事章节
   */
  private generateStorySection(story: string): string {
    const lines: string[] = ['## 📖 血液的自述\n'];

    // 将叙事分段处理，保持段落格式
    const paragraphs = story.split(/\n\n+/);
    for (const paragraph of paragraphs) {
      const trimmed = paragraph.trim();
      if (trimmed) {
        lines.push(trimmed);
        lines.push('');
      }
    }

    return lines.join('\n');
  }

  /**
   * 生成报告尾部
   */
  private generateFooter(metadata: ReportMetadata): string {
    return `---

*本报告由 Blood Journey Storyteller 自动生成*
*血袋号: ${metadata.bagNo} | 患者ID: ${metadata.patientId}*`;
  }

  /**
   * 输出到控制台（彩色）
   */
  async printToConsole(report: string, options?: ConsoleOutputOptions): Promise<void> {
    const opts = { ...this.options, ...options };
    if (!opts.color) {
      console.log(report);
      return;
    }

    // 使用 chalk 渲染彩色输出
    const coloredReport = this.colorizeReport(report);
    console.log(coloredReport);
  }

  /**
   * 为报告添加颜色
   */
  private colorizeReport(report: string): string {
    let result = report;

    // 标题使用青色
    result = result.replace(/^# .+$/gm, (match) => chalk.cyan(match));
    // 二级标题使用蓝色
    result = result.replace(/^## .+$/gm, (match) => chalk.blue(match));
    // 三级标题使用绿色
    result = result.replace(/^### .+$/gm, (match) => chalk.green(match));
    // 风险标注红色
    result = result.replace(/🔴/g, chalk.red('🔴'));
    // 警告标注黄色
    result = result.replace(/🟡/g, chalk.yellow('🟡'));
    // 提示标注蓝色
    result = result.replace(/🔵/g, chalk.blue('🔵'));
    // 代码块保持灰色
    result = result.replace(/```[\s\S]*?```/g, (match) => chalk.gray(match));
    // 粗体文字
    result = result.replace(/\*\*([^*]+)\*\*/g, (_, text) => chalk.bold(text));

    return result;
  }

  /**
   * 保存报告到文件
   */
  async saveToFile(report: string, filePath: string): Promise<void> {
    try {
      // 确保目录存在
      const dir = dirname(filePath);
      await mkdir(dir, { recursive: true });

      // 写入文件
      await writeFile(filePath, report, 'utf-8');

      if (this.options.color) {
        console.log(chalk.green(`\n✅ 报告已保存至: ${filePath}\n`));
      } else {
        console.log(`\n报告已保存至: ${filePath}\n`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (this.options.color) {
        console.error(chalk.red(`\n❌ 保存报告失败: ${errorMessage}\n`));
      } else {
        console.error(`\n保存报告失败: ${errorMessage}\n`);
      }
      throw error;
    }
  }

  /**
   * 格式化时长
   */
  private formatDuration(minutes: number): string {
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

  /**
   * 获取事件图标
   */
  private getEventIcon(eventType: string): string {
    const icons: Record<string, string> = {
      配血: '🔬',
      发血: '📦',
      输血开始: '💉',
      输血结束: '✅',
      输血反应: '⚠️',
      血液回收: '♻️',
      血液报废: '🗑️',
      标本采集: '🧪',
      交叉配血: '🔍',
    };
    return icons[eventType] || '📌';
  }

  /**
   * 获取标记表情符号
   */
  private getFlagEmoji(flag: string): string {
    const emojis: Record<string, string> = {
      START: '🚀',
      END: '🏁',
      TRANSFUSION_START: '💉',
      TRANSFUSION_END: '✅',
      REACTION: '⚠️',
      TIMEOUT: '⏰',
      EXPIRY_APPROACHING: '⚡',
      GAP_ANOMALY: '⚠️',
      KEY_NODE: '⭐',
    };
    return emojis[flag] || '';
  }

  /**
   * 设置选项
   */
  setOptions(options: Partial<ConsoleOutputOptions>): void {
    this.options = { ...this.options, ...options };
  }
}

/**
 * 便捷函数：生成并输出报告
 */
export async function generateReport(
  data: CompleteReportData,
  outputPath?: string,
  consoleOptions?: ConsoleOutputOptions
): Promise<string> {
  const generator = new ReportGenerator(consoleOptions);
  const report = generator.generateMarkdownReport(data);

  // 输出到控制台
  await generator.printToConsole(report, consoleOptions);

  // 保存到文件（如果指定了路径）
  if (outputPath) {
    await generator.saveToFile(report, outputPath);
  }

  return report;
}

/**
 * 便捷函数：生成报告字符串
 */
export function generateMarkdownReport(data: CompleteReportData): string {
  const generator = new ReportGenerator();
  return generator.generateMarkdownReport(data);
}

/**
 * JSON 报告数据接口
 */
export interface JSONReportData {
  /** 报告元数据 */
  metadata: {
    recordId: string;
    generatedAt: string;
    patientName: string;
    patientId: string;
    bagNo: string;
    bloodType: string;
  };
  /** 血液档案 */
  bloodProduct: {
    bagNo: string;
    bloodType: string;
    rhType: string;
    component: string;
    collectedAt: string;
    expiredAt: string;
    volumeMl: number;
  };
  /** 患者信息 */
  patient: {
    patientId: string;
    name: string;
    department: string;
    bedNo: string;
    diagnosis?: string;
    weightKg?: number;
  };
  /** 叙事文本 */
  story: string;
  /** 时间线事件列表 */
  timeline: Array<{
    eventType: string;
    occurredAt: string;
    participant?: string;
    remark?: string;
    durationMinutes?: number;
  }>;
  /** 风险列表 */
  risks: Array<{
    riskType: string;
    severity: string;
    description: string;
    suggestion: string;
  }>;
}

/**
 * 生成 JSON 格式报告
 */
export function generateJSONReport(data: CompleteReportData): string {
  const jsonData: JSONReportData = {
    metadata: {
      recordId: data.metadata.recordId,
      generatedAt: data.metadata.generatedAt.toISOString(),
      patientName: data.metadata.patientName,
      patientId: data.metadata.patientId,
      bagNo: data.metadata.bagNo,
      bloodType: data.metadata.bloodType,
    },
    bloodProduct: {
      bagNo: data.timelineResult.events[0]?.relatedBagNo || data.metadata.bagNo,
      bloodType: data.metadata.bloodType,
      rhType: '', // Would need to be passed in CompleteReportData
      component: '', // Would need to be passed in CompleteReportData
      collectedAt: '', // Would need to be passed in CompleteReportData
      expiredAt: '', // Would need to be passed in CompleteReportData
      volumeMl: 0, // Would need to be passed in CompleteReportData
    },
    patient: {
      patientId: data.metadata.patientId,
      name: data.metadata.patientName,
      department: '', // Would need to be passed in CompleteReportData
      bedNo: '', // Would need to be passed in CompleteReportData
    },
    story: data.story,
    timeline: data.timelineResult.events.map((event) => ({
      eventType: event.eventType,
      occurredAt: event.occurredAt.toISOString(),
      participant: event.participant,
      remark: event.remark,
      durationMinutes: event.durationMinutes,
    })),
    risks: data.risks.map((risk) => ({
      riskType: risk.riskType,
      severity: risk.severity,
      description: risk.description,
      suggestion: risk.suggestion,
    })),
  };

  return JSON.stringify(jsonData, null, 2);
}

/**
 * 生成完整 JSON 报告（支持多记录）
 */
export function generateBatchJSONReport(
  results: Array<{
    metadata: JSONReportData['metadata'];
    story: string;
    timeline: JSONReportData['timeline'];
    risks: JSONReportData['risks'];
    bloodProduct: JSONReportData['bloodProduct'];
    patient: JSONReportData['patient'];
  }>
): string {
  return JSON.stringify(
    {
      summary: {
        totalRecords: results.length,
        generatedAt: new Date().toISOString(),
      },
      records: results,
    },
    null,
    2
  );
}

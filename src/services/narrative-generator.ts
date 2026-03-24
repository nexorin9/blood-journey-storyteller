/**
 * 血液叙事生成器
 * 整合时间线数据、风险检测结果和LLM调用，生成血液第一人称叙事文本
 */

import { callLLM, mergeLLMConfig } from './llm-client.js';
import { renderNarrativePrompt, renderSimplePrompt } from '../prompts/narrative-prompt.js';
import type { TimelineResult } from './timeline-builder.js';
import type {
  RiskFinding,
  BloodProduct,
  Patient,
  LLMConfig,
  TransfusionRecord,
} from '../types/index.js';

/**
 * 叙事生成器配置
 */
export interface NarrativeGeneratorConfig {
  /** 是否使用简化版 Prompt（用于测试） */
  useSimplePrompt?: boolean;
  /** 是否启用流式输出 */
  stream?: boolean;
  /** 流式输出回调 */
  onStreamChunk?: (chunk: string) => void | Promise<void>;
}

/**
 * BloodNarrator 类 - 血液叙事生成器
 */
export class BloodNarrator {
  private config: LLMConfig;

  constructor(config?: Partial<LLMConfig>) {
    this.config = mergeLLMConfig(config);
  }

  /**
   * 生成血液叙事文本
   * @param timeline 时间线结果
   * @param risks 风险发现列表
   * @param record 完整输血记录（包含血液产品和患者信息）
   * @param generatorConfig 生成器配置
   * @returns 叙事文本
   */
  async generateStory(
    timeline: TimelineResult,
    risks: RiskFinding[],
    record: TransfusionRecord,
    generatorConfig?: NarrativeGeneratorConfig
  ): Promise<string> {
    const { useSimplePrompt = false, stream = false, onStreamChunk } = generatorConfig || {};

    // 构建 Prompt
    const prompt = useSimplePrompt
      ? renderSimplePrompt(timeline.events, record.bloodProduct, record.patient)
      : renderNarrativePrompt(timeline, risks, record.bloodProduct, record.patient);

    // 调用 LLM 生成叙事
    if (stream && onStreamChunk) {
      // 流式输出模式
      await callLLMStreamWrapper(prompt, this.config, onStreamChunk);
      return ''; // 流式模式下不返回完整文本
    } else {
      // 非流式输出模式
      const story = await callLLM(prompt, this.config);
      return this.postProcessStory(story);
    }
  }

  /**
   * 后处理叙事文本
   * - 移除可能的 Markdown 代码块标记
   * - 确保格式一致性
   */
  private postProcessStory(story: string): string {
    let processed = story.trim();

    // 移除可能的 markdown 代码块标记
    if (processed.startsWith('```markdown')) {
      processed = processed.slice(11);
    } else if (processed.startsWith('```')) {
      processed = processed.slice(3);
    }

    if (processed.endsWith('```')) {
      processed = processed.slice(0, -3);
    }

    processed = processed.trim();

    // 确保叙事内容不为空
    if (!processed) {
      processed = '这是一袋特殊的血液，经历了完整的输血旅程，希望为患者带来温暖和希望。';
    }

    return processed;
  }

  /**
   * 生成血液档案卡片（Markdown 格式）
   */
  generateBloodCard(bloodProduct: BloodProduct, patient: Patient): string {
    const formatDate = (date: Date): string => {
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    };

    const lines: string[] = [
      '## 血液档案',
      '',
      '| 项目 | 信息 |',
      '|------|------|',
      `| 血袋号 | ${bloodProduct.bagNo} |`,
      `| 血型 | ${bloodProduct.bloodType}型 ${bloodProduct.rhType} |`,
      `| 血液成分 | ${bloodProduct.component} |`,
      `| 采血日期 | ${formatDate(bloodProduct.collectedAt)} |`,
      `| 有效期 | ${formatDate(bloodProduct.expiredAt)} |`,
      `| 血量 | ${bloodProduct.volumeMl} ml |`,
      '',
      '### 患者信息',
      '',
      '| 项目 | 信息 |',
      '|------|------|',
      `| 患者ID | ${patient.patientId} |`,
      `| 姓名 | ${patient.name} |`,
      `| 科室 | ${patient.department} |`,
      `| 床号 | ${patient.bedNo} |`,
    ];

    if (patient.diagnosis) {
      lines.push(`| 诊断 | ${patient.diagnosis} |`);
    }

    if (patient.weightKg) {
      lines.push(`| 体重 | ${patient.weightKg} kg |`);
    }

    return lines.join('\n');
  }

  /**
   * 生成风险汇总卡片（Markdown 格式）
   */
  generateRiskCard(risks: RiskFinding[]): string {
    if (risks.length === 0) {
      return '### 风险检测\n\n✅ 本次输血未检测到显著风险';
    }

    const lines: string[] = ['### 风险检测\n'];

    // 按严重程度分组
    const critical = risks.filter((r) => r.severity === 'CRITICAL');
    const warning = risks.filter((r) => r.severity === 'WARNING');
    const info = risks.filter((r) => r.severity === 'INFO');

    if (critical.length > 0) {
      lines.push('🔴 **严重风险**');
      for (const risk of critical) {
        lines.push(`- 【${risk.riskType}】${risk.description}`);
        lines.push(`  → ${risk.suggestion}`);
      }
      lines.push('');
    }

    if (warning.length > 0) {
      lines.push('🟡 **警告风险**');
      for (const risk of warning) {
        lines.push(`- 【${risk.riskType}】${risk.description}`);
        lines.push(`  → ${risk.suggestion}`);
      }
      lines.push('');
    }

    if (info.length > 0) {
      lines.push('🔵 **提示信息**');
      for (const risk of info) {
        lines.push(`- 【${risk.riskType}】${risk.description}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * 生成完整叙事报告（包含元数据）
   */
  async generateCompleteStory(
    timeline: TimelineResult,
    risks: RiskFinding[],
    record: TransfusionRecord,
    generatorConfig?: NarrativeGeneratorConfig
  ): Promise<{
    story: string;
    bloodCard: string;
    riskCard: string;
  }> {
    const story = await this.generateStory(timeline, risks, record, generatorConfig);
    const bloodCard = this.generateBloodCard(record.bloodProduct, record.patient);
    const riskCard = this.generateRiskCard(risks);

    return {
      story,
      bloodCard,
      riskCard,
    };
  }

  /**
   * 更新 LLM 配置
   */
  updateConfig(newConfig: Partial<LLMConfig>): void {
    this.config = mergeLLMConfig(newConfig);
  }
}

/**
 * 流式调用包装器
 */
async function callLLMStreamWrapper(
  prompt: string,
  config: LLMConfig,
  onChunk: (chunk: string) => void | Promise<void>
): Promise<void> {
  const { callLLMStream } = await import('./llm-client.js');
  await callLLMStream(prompt, config, onChunk);
}

/**
 * 便捷函数：生成血液叙事
 * @param timeline 时间线结果
 * @param risks 风险发现列表
 * @param record 完整输血记录
 * @param config LLM 配置
 * @returns 叙事文本
 */
export async function generateBloodStory(
  timeline: TimelineResult,
  risks: RiskFinding[],
  record: TransfusionRecord,
  config?: Partial<LLMConfig>
): Promise<string> {
  const narrator = new BloodNarrator(config);
  return await narrator.generateStory(timeline, risks, record);
}

/**
 * 便捷函数：生成完整叙事报告数据
 */
export async function generateCompleteStoryData(
  timeline: TimelineResult,
  risks: RiskFinding[],
  record: TransfusionRecord,
  config?: Partial<LLMConfig>
): Promise<{
  story: string;
  bloodCard: string;
  riskCard: string;
}> {
  const narrator = new BloodNarrator(config);
  return await narrator.generateCompleteStory(timeline, risks, record);
}

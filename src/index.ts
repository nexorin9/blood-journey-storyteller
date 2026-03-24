#!/usr/bin/env node

import { Command } from 'commander';
import { parseTransfusionCSV } from './parsers/csv-parser.js';
import { buildTransfusionTimeline } from './services/timeline-builder.js';
import { detectAllRisks } from './services/risk-detector.js';
import { BloodNarrator } from './services/narrative-generator.js';
import { ReportGenerator } from './services/report-generator.js';
import { getDefaultLLMConfig, mergeLLMConfig } from './services/llm-client.js';
import { type CLIOptions, type TransfusionRecord, type RiskFinding } from './types/index.js';
import chalk from 'chalk';
import { config as dotenvConfig } from 'dotenv';
import type { TimelineResult } from './services/timeline-builder.js';
import fs from 'fs/promises';
import path from 'path';

// 加载 .env 环境变量
dotenvConfig();

const VERSION = '1.0.0';

/**
 * 打印带颜色的日志
 */
function log(
  verbose: boolean,
  message: string,
  color: 'info' | 'success' | 'warn' | 'error' = 'info'
): void {
  if (!verbose) return;

  const colors = {
    info: chalk.blue,
    success: chalk.green,
    warn: chalk.yellow,
    error: chalk.red,
  };

  console.log(colors[color](message));
}

/**
 * 打印进度
 */
function progress(message: string): void {
  console.log(chalk.cyan('\u23F3 ' + message));
}

/**
 * 打印成功
 */
function success(message: string): void {
  console.log(chalk.green('\u2705 ' + message));
}

/**
 * 打印警告
 */
function warn(message: string): void {
  console.log(chalk.yellow('\u26A0\uFE0F  ' + message));
}

/**
 * 打印错误
 */
function error(message: string): void {
  console.error(chalk.red('\u274C ' + message));
}

/**
 * 检查路径是文件还是目录
 */
async function getInputType(inputPath: string): Promise<'file' | 'directory' | 'not-found'> {
  try {
    const stats = await fs.stat(inputPath);
    if (stats.isDirectory()) {
      return 'directory';
    }
    return 'file';
  } catch {
    return 'not-found';
  }
}

/**
 * 获取目录下所有 CSV 文件
 */
async function getCSVFiles(dirPath: string): Promise<string[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const csvFiles: string[] = [];

  for (const entry of entries) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.csv')) {
      csvFiles.push(path.join(dirPath, entry.name));
    }
  }

  return csvFiles.sort();
}

/**
 * 确保输出目录存在
 */
async function ensureOutputDir(outputPath: string): Promise<void> {
  const dir = path.dirname(outputPath);
  await fs.mkdir(dir, { recursive: true });
}

/**
 * 生成批量处理汇总报告
 */
function generateBatchSummaryReport(
  results: Array<{
    file: string;
    success: boolean;
    records: number;
    risks: number;
    error?: string;
  }>,
  allRisks: RiskFinding[]
): string {
  const successCount = results.filter((r) => r.success).length;
  const failCount = results.filter((r) => !r.success).length;

  const criticalRisks = allRisks.filter((r) => r.severity === 'CRITICAL');
  const warningRisks = allRisks.filter((r) => r.severity === 'WARNING');
  const infoRisks = allRisks.filter((r) => r.severity === 'INFO');

  const fileList = results
    .map((r, i) => {
      const status = r.success ? chalk.green('✓') : chalk.red('✗');
      const riskInfo = r.success ? ` | 风险: ${r.risks}` : '';
      const errorInfo = !r.success ? ` | 错误: ${r.error}` : '';
      return `${i + 1}. ${status} ${path.basename(r.file)}${riskInfo}${errorInfo}`;
    })
    .join('\n');

  const riskList =
    allRisks.length > 0
      ? allRisks
          .slice(0, 20)
          .map((r) => `- 【${r.severity}】${r.description}`)
          .join('\n')
      : '无';

  return `# 📊 批量处理汇总报告

## 处理结果统计

| 指标 | 数值 |
|------|------|
| 总文件数 | ${results.length} |
| 成功 | ${successCount} |
| 失败 | ${failCount} |

## 风险概览

| 严重程度 | 数量 |
|----------|------|
| 严重（CRITICAL） | ${criticalRisks.length} |
| 警告（WARNING） | ${warningRisks.length} |
| 提示（INFO） | ${infoRisks.length} |

## 文件处理详情

${fileList}

## 风险清单（前20条）

${riskList}

${allRisks.length > 20 ? `\n... 还有 ${allRisks.length - 20} 条风险未显示\n` : ''}

---

*报告生成时间: ${new Date().toLocaleString('zh-CN')}*
`;
}

/**
 * 生成模拟叙事（当无 API key 时使用）
 */
function generateMockStory(
  timeline: TimelineResult,
  risks: RiskFinding[],
  record: TransfusionRecord
): string {
  const { bloodProduct, patient, events } = record;

  // 按时间顺序排列事件
  const sortedEvents = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  const eventDescriptions = sortedEvents
    .map((e) => {
      const time = e.occurredAt.toLocaleString('zh-CN');
      const participant = e.participant ? `（由 ${e.participant}）` : '';
      return `- **${e.eventType}** ${time}${participant} ${e.remark || ''}`;
    })
    .join('\n');

  const riskWarnings =
    risks.length > 0
      ? '\n\n⚠️ **风险提示：**\n' +
        risks.map((r) => `- 【${r.severity}】${r.description}：${r.suggestion}`).join('\n')
      : '\n\n✅ 本次输血流程未检测到明显风险点。';

  return `## 🩸 血液自述（模拟叙事 - 测试模式）

我是血袋 **${bloodProduct.bagNo}**，成分为 **${bloodProduct.component}**，血型 **${bloodProduct.bloodType}${bloodProduct.rhType}**。

### 📍 我的旅程时间线

${eventDescriptions}

### 👤 患者信息
- 姓名：${patient.name}
- 科室：${patient.department} ${patient.bedNo}
- 诊断：${patient.diagnosis || '未知'}

### 📊 血液档案
- 采血日期：${bloodProduct.collectedAt.toLocaleDateString('zh-CN')}
- 有效期至：${bloodProduct.expiredAt.toLocaleDateString('zh-CN')}
- 血量：${bloodProduct.volumeMl} ml

${riskWarnings}

---

*此为模拟叙事，实际叙事需配置 OPENAI_API_KEY。*
`;
}

/**
 * 处理单个 CSV 文件
 */
async function processSingleFile(
  inputFile: string,
  outputPath: string | undefined,
  model: string | undefined,
  apiKey: string | undefined,
  verbose: boolean,
  format: 'markdown' | 'json',
  narrator: BloodNarrator,
  useMockNarrative: boolean
): Promise<{
  records: number;
  risks: number;
  stories: string[];
  timelineResults: TimelineResult[];
  allRisks: RiskFinding[];
  validRecords: TransfusionRecord[];
  parseResult: Awaited<ReturnType<typeof parseTransfusionCSV>>;
}> {
  progress(`正在解析 CSV 文件: ${path.basename(inputFile)}`);
  log(verbose, `  输入文件: ${inputFile}`);

  const parseResult = await parseTransfusionCSV(inputFile);

  if (parseResult.errors.length > 0) {
    warn(`CSV 解析完成，但有 ${parseResult.errors.length} 个解析错误`);
    parseResult.errors.forEach((err, i) => {
      warn(`  [${i + 1}] 行 ${err.rowNumber || '?'}: ${err.message}`);
    });
  }

  if (parseResult.records.length === 0) {
    error('未能从 CSV 文件中解析出任何有效记录');
    throw new Error('无有效记录');
  }

  success(`成功解析 ${parseResult.records.length} 条记录`);
  log(verbose, `  有效记录: ${parseResult.records.length}, 解析错误: ${parseResult.errors.length}`);

  const validRecords: TransfusionRecord[] = parseResult.records;

  // 步骤2: 构建时间线
  progress('正在构建事件时间线...');
  const timelineResults: TimelineResult[] = buildTransfusionTimeline(validRecords);
  success(`构建了 ${timelineResults.length} 条时间线`);

  // 步骤3: 风险检测
  progress('正在检测潜在风险...');
  const risksMap = detectAllRisks(timelineResults, validRecords);

  const allRisks: RiskFinding[] = [];
  for (const risks of risksMap.values()) {
    allRisks.push(...risks);
  }

  if (allRisks.length > 0) {
    const criticalCount = allRisks.filter((r) => r.severity === 'CRITICAL').length;
    const warningCount = allRisks.filter((r) => r.severity === 'WARNING').length;
    const infoCount = allRisks.filter((r) => r.severity === 'INFO').length;

    warn(`检测到 ${allRisks.length} 个风险点`);
    log(verbose, `  严重: ${criticalCount}, 警告: ${warningCount}, 提示: ${infoCount}`);
  } else {
    success('未检测到明显风险点');
  }

  // 步骤4: 生成叙事
  progress('正在生成血液叙事（LLM 调用中）...');
  log(verbose, `  使用模型: ${model || 'gpt-4o-mini'}`);

  const stories: string[] = [];

  for (let i = 0; i < timelineResults.length; i++) {
    const timeline = timelineResults[i];
    const record = validRecords[i];
    const recordId = record.recordId;
    const recordRisks = risksMap.get(recordId) || [];

    if (verbose) {
      log(
        verbose,
        `  正在处理第 ${i + 1}/${timelineResults.length} 条记录 (血袋号: ${record.bloodProduct.bagNo})`
      );
    }

    if (useMockNarrative) {
      const mockStory = generateMockStory(timeline, recordRisks, record);
      stories.push(mockStory);
    } else {
      try {
        const story = await narrator.generateStory(timeline, recordRisks, record);
        stories.push(story);
      } catch (err) {
        error(`生成叙事失败 (血袋号: ${record.bloodProduct.bagNo}): ${(err as Error).message}`);
        stories.push(`[叙事生成失败: ${(err as Error).message}]`);
      }
    }
  }

  success(`成功生成 ${stories.length} 条血液叙事`);

  // 步骤5: 生成报告
  progress('正在生成报告...');
  const reportGenerator = new ReportGenerator();

  if (format === 'json') {
    const jsonReport = {
      metadata: timelineResults.map((_t, i) => ({
        recordId: validRecords[i].recordId,
        generatedAt: new Date().toISOString(),
        patientName: validRecords[i].patient.name,
        patientId: validRecords[i].patient.patientId,
        bagNo: validRecords[i].bloodProduct.bagNo,
        bloodType: validRecords[i].bloodProduct.bloodType,
      })),
      stories,
      timelines: timelineResults.map((t) => t.events),
      risks: allRisks,
    };

    if (outputPath) {
      await ensureOutputDir(outputPath);
      await fs.writeFile(outputPath, JSON.stringify(jsonReport, null, 2), 'utf-8');
      success(`报告已保存到: ${outputPath}`);
    } else {
      console.log(JSON.stringify(jsonReport, null, 2));
    }
  } else {
    const bloodCard = narrator.generateBloodCard(
      validRecords[0].bloodProduct,
      validRecords[0].patient
    );
    const riskCard = narrator.generateRiskCard(allRisks);

    const fullReport = reportGenerator.generateMarkdownReport({
      story: stories.join('\n\n---\n\n'),
      bloodCard,
      riskCard,
      timelineResult: timelineResults[0],
      risks: allRisks,
      metadata: {
        recordId: validRecords[0]?.recordId || 'N/A',
        generatedAt: new Date(),
        patientName: validRecords[0]?.patient.name || 'N/A',
        patientId: validRecords[0]?.patient.patientId || 'N/A',
        bagNo: validRecords[0]?.bloodProduct.bagNo || 'N/A',
        bloodType: validRecords[0]?.bloodProduct.bloodType || 'N/A',
      },
      indication: validRecords[0]?.indication,
      prescriber: validRecords[0]?.prescriber,
    });

    if (outputPath) {
      await reportGenerator.saveToFile(fullReport, outputPath);
      success(`报告已保存到: ${outputPath}`);
    } else {
      reportGenerator.printToConsole(fullReport);
    }
  }

  return {
    records: parseResult.records.length,
    risks: allRisks.length,
    stories,
    timelineResults,
    allRisks,
    validRecords,
    parseResult,
  };
}

/**
 * 主处理流程
 */
async function main(options: CLIOptions): Promise<void> {
  const { input, output, model, apiKey, verbose = false, format = 'markdown' } = options;

  if (verbose) {
    console.log(chalk.bold('\n🩸 血液旅程叙事生成器 v' + VERSION + '\n'));
  }

  try {
    // 检查输入是文件还是目录
    const inputType = await getInputType(input);

    if (inputType === 'not-found') {
      error(`输入路径不存在: ${input}`);
      process.exit(1);
    }

    // 获取 LLM 配置
    let llmConfig = getDefaultLLMConfig();
    llmConfig = mergeLLMConfig({
      model: model || llmConfig.model,
      apiKey: apiKey || llmConfig.apiKey,
    });

    const narrator = new BloodNarrator(llmConfig);
    const useMockNarrative = !llmConfig.apiKey;

    if (useMockNarrative) {
      warn('未设置 OPENAI_API_KEY，将生成模拟叙事（测试模式）');
    }

    if (inputType === 'directory') {
      // 批量处理模式
      progress(`正在扫描目录: ${input}`);
      const csvFiles = await getCSVFiles(input);

      if (csvFiles.length === 0) {
        error('目录中没有找到 CSV 文件');
        process.exit(1);
      }

      success(`找到 ${csvFiles.length} 个 CSV 文件`);

      // 确定输出目录
      const outputDir = output || path.join(path.dirname(input), 'outputs');
      await fs.mkdir(outputDir, { recursive: true });

      const batchResults: Array<{
        file: string;
        success: boolean;
        records: number;
        risks: number;
        error?: string;
      }> = [];
      const allRisks: RiskFinding[] = [];

      for (let i = 0; i < csvFiles.length; i++) {
        const csvFile = csvFiles[i];
        const basename = path.basename(csvFile, '.csv');
        const outputFile = path.join(outputDir, `${basename}.${format === 'json' ? 'json' : 'md'}`);

        console.log(chalk.bold(`\n${chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')}`));
        console.log(chalk.bold(`处理文件 ${i + 1}/${csvFiles.length}: ${path.basename(csvFile)}`));
        console.log(chalk.bold(`${chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')}`));

        try {
          const result = await processSingleFile(
            csvFile,
            outputFile,
            model,
            apiKey,
            verbose,
            format,
            narrator,
            useMockNarrative
          );

          batchResults.push({
            file: csvFile,
            success: true,
            records: result.records,
            risks: result.allRisks.length,
          });
          allRisks.push(...result.allRisks);
        } catch (err) {
          error(`处理文件失败: ${(err as Error).message}`);
          batchResults.push({
            file: csvFile,
            success: false,
            records: 0,
            risks: 0,
            error: (err as Error).message,
          });
        }
      }

      // 生成批量汇总报告
      console.log(chalk.bold(`\n${chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')}`));
      console.log(chalk.bold('批量处理汇总'));
      console.log(chalk.bold(`${chalk.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')}`));

      const summaryReport = generateBatchSummaryReport(batchResults, allRisks);
      const summaryPath = path.join(
        outputDir,
        `batch-summary.${format === 'json' ? 'json' : 'md'}`
      );

      if (format === 'json') {
        const jsonSummary = {
          summary: {
            total: batchResults.length,
            success: batchResults.filter((r) => r.success).length,
            failed: batchResults.filter((r) => !r.success).length,
          },
          risks: {
            critical: allRisks.filter((r) => r.severity === 'CRITICAL').length,
            warning: allRisks.filter((r) => r.severity === 'WARNING').length,
            info: allRisks.filter((r) => r.severity === 'INFO').length,
          },
          files: batchResults,
          riskDetails: allRisks,
        };
        await fs.writeFile(summaryPath, JSON.stringify(jsonSummary, null, 2), 'utf-8');
      } else {
        await fs.writeFile(summaryPath, summaryReport, 'utf-8');
      }

      success(`汇总报告已保存到: ${summaryPath}`);

      // 打印汇总信息
      const successCount = batchResults.filter((r) => r.success).length;
      const failCount = batchResults.filter((r) => !r.success).length;

      console.log(chalk.bold('\n📊 处理汇总:'));
      console.log(`   总文件数: ${batchResults.length}`);
      console.log(`   成功: ${chalk.green(successCount)}`);
      console.log(`   失败: ${failCount > 0 ? chalk.red(failCount) : 0}`);
      console.log(`   总风险点: ${allRisks.length}`);
      console.log(`   汇总报告: ${summaryPath}`);

      console.log(chalk.green('\n✨ 批量处理完成！\n'));
    } else {
      // 单文件处理模式
      await processSingleFile(
        input,
        output,
        model,
        apiKey,
        verbose,
        format,
        narrator,
        useMockNarrative
      );

      console.log(chalk.green('\n✨ 处理完成！\n'));
    }
  } catch (err) {
    error(`程序执行出错: ${(err as Error).message}`);
    if (verbose) {
      console.error(err);
    }
    process.exit(1);
  }
}

/**
 * 创建命令行程序
 */
function createCommand(): Command {
  const program = new Command();

  program
    .name('blood-journey-storyteller')
    .description('输入输血记录CSV，用LLM将血液从配血到输注的全过程拟人化为第一人称叙事报告')
    .version(VERSION);

  program
    .option('-i, --input <path>', '输入 CSV 文件路径或包含 CSV 文件的目录路径（必填）')
    .option('-o, --output <path>', '输出报告文件路径（单文件模式）或输出目录路径（批量模式）')
    .option('-m, --model <model>', 'LLM 模型名称（默认: gpt-4o-mini）')
    .option('-k, --api-key <key>', 'OpenAI API Key（优先级高于 .env）')
    .option('-f, --format <format>', '输出格式: markdown 或 json（默认: markdown）')
    .option('-v, --verbose', '显示详细日志');

  program.action(async (options) => {
    // 参数校验
    if (!options.input) {
      error('必须指定输入文件路径或目录路径（--input）');
      program.help();
      process.exit(1);
    }

    // 校验 format 参数
    if (options.format && !['markdown', 'json'].includes(options.format as string)) {
      error('format 参数必须是 markdown 或 json');
      program.help();
      process.exit(1);
    }

    await main({
      input: options.input,
      output: options.output,
      model: options.model,
      apiKey: options.apiKey,
      verbose: options.verbose ?? false,
      format: options.format || 'markdown',
    });
  });

  return program;
}

// 导出函数供测试使用
export { main, createCommand, VERSION };

// 主入口
const program = createCommand();
program.parse(process.argv);

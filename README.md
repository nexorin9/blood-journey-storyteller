# Blood Journey Storyteller（输血记录拟人化生成器）

## 项目简介

输入输血记录 CSV，用 LLM 将血液从配血到输注的全过程拟人化为第一人称叙事报告。帮助输血科和临床医护人员以全新视角理解输血全流程，提升安全意识，发现潜在风险。

## 技术栈

- **运行时**：Node.js
- **语言**：TypeScript
- **CLI 框架**：Commander.js
- **CSV 解析**：PapaParse
- **数据校验**：Zod
- **LLM 调用**：OpenAI 兼容接口

## 功能特性

- CSV 输血记录解析与校验
- 输血事件时间线构建
- 风险检测（超时、过期、剂量异常等）
- LLM 驱动的第一人称血液叙事生成
- Markdown 报告输出
- 支持批量处理
- 支持 JSON 输出格式

## 安装

```bash
npm install
```

## 全局安装（CLI 工具）

本项目支持作为全局 CLI 工具安装使用：

```bash
# 在项目目录运行
npm link

# 之后即可全局使用
blood-journey-storyteller --help
```

或直接通过 npm 安装：

```bash
npm install -g blood-journey-storyteller
```

## 使用方法

### 基本用法

```bash
npm run build
npm run start -- --input data/sample-normal.csv --output report.md
```

### 开发模式

```bash
npm run dev -- --input data/sample-normal.csv --verbose
```

### CLI 参数

| 参数 | 说明 | 默认值 |
|------|------|--------|
| `--input <file>` | 输入 CSV 文件路径（必填） | - |
| `--output <file>` | 输出报告路径 | 控制台输出 |
| `--model <model>` | LLM 模型 | gpt-4o-mini |
| `--api-key <key>` | API 密钥（优先级高于 .env） | - |
| `--format <json\|markdown>` | 输出格式 | markdown |
| `--verbose` | 显示详细日志 | false |

### 环境配置

在项目根目录创建 `.env` 文件：

```env
OPENAI_API_KEY=your_api_key_here
```

## 项目结构

```
blood-journey-storyteller/
├── src/
│   ├── index.ts              # CLI 入口，解析命令行参数，串联主流程
│   ├── types/
│   │   └── index.ts          # 数据模型定义（BloodProduct、Patient、TransfusionEvent、TransfusionRecord）
│   ├── parsers/
│   │   └── csv-parser.ts     # CSV 解析模块，支持多格式日期、字段映射、错误收集
│   ├── validators/
│   │   └── transfusion-validator.ts  # Zod 数据校验，必填字段、值域、格式校验
│   ├── services/
│   │   ├── timeline-builder.ts       # 事件时间线构建，支持排序和间隙检测
│   │   ├── risk-detector.ts          # 风险检测，支持超时/过期/反应缺失等风险
│   │   ├── llm-client.ts              # LLM API 调用封装，支持 OpenAI 兼容接口、重试、流式
│   │   ├── narrative-generator.ts    # 血液叙事生成器，整合时间线和风险
│   │   └── report-generator.ts        # Markdown/JSON 报告生成
│   └── prompts/
│       └── narrative-prompt.ts        # 血液第一人称叙事 Prompt 模板
├── data/                     # 示例数据目录
│   ├── sample-normal.csv     # 正常输血流程（5个事件节点）
│   ├── sample-risky.csv      # 含超时/过期风险（6个事件节点）
│   └── sample-multi-bag.csv  # 多袋输血记录
├── templates/                # 报告模板（预留）
├── package.json
├── tsconfig.json
├── .gitignore
└── .env.example
```

### 各模块说明

| 模块 | 说明 |
|------|------|
| `types/` | 使用 TypeScript interface + Zod schema 定义输血记录数据结构，含运行时校验 |
| `parsers/` | 将 CSV 字段映射为结构化对象，处理日期格式和类型转换 |
| `validators/` | Zod schema 校验必填字段（血袋号、血型、时间戳等）、值域（血量、Rh阴性/阳性等） |
| `timeline-builder` | 将事件序列排序、计算间隙、标记超时/异常节点 |
| `risk-detector` | 检测超时未输注、血袋过期、连续输注时间异常、反应记录缺失等风险 |
| `llm-client` | 封装 OpenAI API，支持 baseURL、temperature、超时和最多3次重试 |
| `narrative-generator` | 调用 LLM 生成血液第一人称叙事，风险点自然嵌入故事中 |
| `report-generator` | 生成结构化 Markdown（含血液档案卡片、时间线、风险汇总）或 JSON |

## 示例数据

项目提供了 3 个示例 CSV 文件用于测试，字段说明如下：

| 字段 | 说明 | 示例 |
|------|------|------|
| `患者ID` | 患者唯一标识 | P001 |
| `患者姓名` | 患者姓名 | 张三 |
| `科室` | 所在科室 | 心外科 |
| `床号` | 床位号 | 15床 |
| `血袋号` | 血袋唯一编号 | B20240315001 |
| `血型` | ABO血型 | A |
| `Rh血型` | Rh阳性/阴性 | 阳性 |
| `血液成分` | 红细胞/血浆/血小板等 | 红细胞 |
| `血量` | 输血量（mL） | 200 |
| `配血时间` | 配血完成时间 | 2024/3/15 9:00 |
| `发血时间` | 血库发血时间 | 2024/3/15 10:00 |
| `输注开始时间` | 开始输注时间 | 2024/3/15 11:00 |
| `输注结束时间` | 输注完成时间 | 2024/3/15 14:00 |
| `输血反应` | 有无输血反应 | 无 |

示例文件：

- `data/sample-normal.csv` - 正常输血流程
- `data/sample-risky.csv` - 含风险输血记录（超时未输注、血袋接近有效期）
- `data/sample-multi-bag.csv` - 同一患者多袋血（需分批处理）

## 报告输出

生成的报告包含：

1. **血液档案卡片** - 血袋号、血型、血液成分等基本信息
2. **事件时间线** - 配血→发血→输注→结束完整流程
3. **风险汇总** - 检测到的各类风险及建议
4. **血液叙事** - LLM 生成的血液第一人称故事

### 报告示例输出（简化版）

```markdown
# 🩸 血液旅程叙事报告

## 血液档案卡片

| 项目 | 内容 |
|------|------|
| 血袋号 | B20240315001 |
| 血型 | A型 Rh阳性 |
| 血液成分 | 红细胞悬液 |
| 血量 | 200 mL |
| 采血日期 | 2024-03-10 |
| 有效期 | 2024-04-10 |
| 患者 | 张三（心外科 15床） |

## 事件时间线

| 时间 | 事件 | 参与者 | 备注 |
|------|------|--------|------|
| 09:00 | 配血完成 | 输血科-李医生 | 交叉配血相容 |
| 10:00 | 发血 | 血库-王护士 | 冷链转运 |
| 11:00 | 输注开始 | 病房-赵护士 | 患者无不适 |
| 14:00 | 输注结束 | 病房-赵护士 | 顺利输注 |

## 风险检测结果

| 风险类型 | 严重程度 | 描述 | 建议 |
|----------|----------|------|------|
| （无） | - | 未检测到明显风险 | 继续观察 |

## 🩸 我的旅程

> 我是一袋来自A型血库的200mL红细胞悬液，编号B20240315001。
> 经过严格配型，我与张三的身体达成了默契。
> 从血库到病房，我经历了两个小时的等待...
> 最终，我顺利完成了使命，为患者带去生命的活力。

---
*报告生成时间: 2024-03-15 15:30*
```

### JSON 输出格式

使用 `--format json` 参数可输出结构化 JSON 报告，便于与其他系统集成：

```bash
blood-journey-storyteller --input data/sample-normal.csv --format json --output report.json
```

JSON 报告包含以下字段：

| 字段 | 说明 |
|------|------|
| `metadata` | 报告元数据（recordId, generatedAt, patientName, patientId, bagNo, bloodType） |
| `bloodProduct` | 血液产品信息（血袋号、血型、Rh血型、血液成分、采血日期、有效期、血量） |
| `patient` | 患者信息（患者ID、姓名、科室、床号、诊断、体重） |
| `story` | 血液叙事文本 |
| `timeline` | 事件时间线数组（事件类型、发生时间、参与者、备注、持续时间） |
| `risks` | 风险列表（风险类型、严重程度、描述、建议） |

批量处理时，JSON 输出包含 `summary` 和 `records` 数组。

## 常见问题

**Q: 提示 "找不到 CSV 文件"？**
请确认 `--input` 参数使用的是**完整路径**或**相对于当前目录的正确路径**。例如：
```bash
# 完整路径
blood-journey-storyteller --input C:\data\sample-normal.csv

# 相对路径（从项目根目录执行）
blood-journey-storyteller --input data/sample-normal.csv
```

**Q: API 调用失败？**
1. 确认 `.env` 文件中 `OPENAI_API_KEY` 已正确填写
2. 或通过 `--api-key` 参数直接传入：`--api-key sk-xxxx`
3. 检查网络连接是否正常

**Q: CSV 校验报错？**
检查 CSV 文件是否包含所有**必填字段**：患者ID、患者姓名、血袋号、血型、配血时间、输注开始时间、输注结束时间。可加 `--verbose` 查看详细错误：
```bash
blood-journey-storyteller --input data/sample-normal.csv --verbose
```

**Q: 如何查看帮助？**
```bash
blood-journey-storyteller --help
```

**Q: 如何查看版本？**
```bash
blood-journey-storyteller --version
```

**Q: 批量处理多个 CSV？**
将多个 CSV 放入同一目录，使用 `--input <目录路径>` 即可批量处理：
```bash
blood-journey-storyteller --input ./data --output ./reports --format markdown
```
批量处理后会生成汇总报告（summary）和各记录的独立报告。

**Q: 支持哪些 LLM 模型？**
支持 OpenAI 兼容接口的所有模型。默认使用 `gpt-4o-mini`，可通过 `--model` 参数指定其他模型（如 `gpt-4o`、`claude-3-sonnet` 等）。

**Q: 报告能保存为文件吗？**
使用 `--output <文件路径>` 参数即可保存为文件；不指定则输出到控制台。JSON 格式需配合 `--format json` 使用。

## License

MIT

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |

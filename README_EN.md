# Blood Journey Storyteller

## Project Overview

Input transfusion record CSVs and use LLM to generate first-person narrative reports that personify the entire process of blood from cross-matching to infusion. Helps transfusion departments and clinical医护人员 understand the full transfusion process from a fresh perspective, enhance safety awareness, and discover potential risks.

## Tech Stack

- **Runtime**: Node.js
- **Language**: TypeScript
- **CLI Framework**: Commander.js
- **CSV Parsing**: PapaParse
- **Data Validation**: Zod
- **LLM Calls**: OpenAI Compatible Interface

## Features

- CSV transfusion record parsing and validation
- Transfusion event timeline construction
- Risk detection (timeout, expired, dosage anomalies, etc.)
- LLM-driven first-person blood narrative generation
- Markdown report output
- Batch processing support
- JSON output format support

## Installation

```bash
npm install
```

## Global Installation (CLI Tool)

This project supports global CLI installation:

```bash
# Run in project directory
npm link

# Then use globally
blood-journey-storyteller --help
```

Or install directly via npm:

```bash
npm install -g blood-journey-storyteller
```

## Usage

### Basic Usage

```bash
npm run build
npm run start -- --input data/sample-normal.csv --output report.md
```

### Development Mode

```bash
npm run dev -- --input data/sample-normal.csv --verbose
```

### CLI Parameters

| Parameter | Description | Default |
|------|------|--------|
| `--input <file>` | Input CSV file path (required) | - |
| `--output <file>` | Output report path | Console output |
| `--model <model>` | LLM model | gpt-4o-mini |
| `--api-key <key>` | API key (takes priority over .env) | - |
| `--format <json\|markdown>` | Output format | markdown |
| `--verbose` | Show detailed logs | false |

### Environment Configuration

Create a `.env` file in the project root:

```env
OPENAI_API_KEY=your_api_key_here
```

## Project Structure

```
blood-journey-storyteller/
├── src/
│   ├── index.ts              # CLI entry, parse command-line arguments, orchestrate main flow
│   ├── types/
│   │   └── index.ts          # Data model definitions (BloodProduct, Patient, TransfusionEvent, TransfusionRecord)
│   ├── parsers/
│   │   └── csv-parser.ts     # CSV parsing module, supports multiple date formats, field mapping, error collection
│   ├── validators/
│   │   └── transfusion-validator.ts  # Zod data validation, required fields, value ranges, format validation
│   ├── services/
│   │   ├── timeline-builder.ts       # Event timeline construction, supports sorting and gap detection
│   │   ├── risk-detector.ts          # Risk detection, supports timeout/expired/missing reaction risks
│   │   ├── llm-client.ts              # LLM API call wrapper, supports OpenAI compatible interface, retry, streaming
│   │   ├── narrative-generator.ts    # Blood narrative generator, integrates timeline and risks
│   │   └── report-generator.ts        # Markdown/JSON report generation
│   └── prompts/
│       └── narrative-prompt.ts        # Blood first-person narrative Prompt template
├── data/                     # Sample data directory
│   ├── sample-normal.csv     # Normal transfusion flow (5 event nodes)
│   ├── sample-risky.csv      # Contains timeout/expired risks (6 event nodes)
│   └── sample-multi-bag.csv  # Multi-bag transfusion record
├── templates/                # Report templates (reserved)
├── package.json
├── tsconfig.json
├── .gitignore
└── .env.example
```

### Module Descriptions

| Module | Description |
|------|------|
| `types/` | TypeScript interfaces + Zod schemas define transfusion record data structures with runtime validation |
| `parsers/` | Maps CSV fields to structured objects, handles date format and type conversion |
| `validators/` | Zod schema validates required fields (bag number, blood type, timestamp, etc.), value ranges (blood volume, Rh negative/positive, etc.) |
| `timeline-builder` | Sorts event sequences, calculates gaps, marks timeout/abnormal nodes |
| `risk-detector` | Detects risks such as timeout before infusion, expired blood bags, abnormal continuous transfusion duration, missing reaction records |
| `llm-client` | Wraps OpenAI API, supports baseURL, temperature, timeout, and up to 3 retries |
| `narrative-generator` | Calls LLM to generate blood first-person narrative, risk points naturally embedded in the story |
| `report-generator` | Generates structured Markdown (with blood profile card, timeline, risk summary) or JSON |

## Sample Data

The project provides 3 sample CSV files for testing, with field descriptions as follows:

| Field | Description | Example |
|------|------|------|
| `PatientID` | Patient unique identifier | P001 |
| `PatientName` | Patient name | Zhang San |
| `Department` | Department | Cardiac Surgery |
| `BedNo` | Bed number | Bed 15 |
| `BagNo` | Blood bag unique number | B20240315001 |
| `BloodType` | ABO blood type | A |
| `RhType` | Rh positive/negative | Positive |
| `BloodComponent` | Red blood cells/plasma/platelets, etc. | Red Blood Cells |
| `Volume` | Transfusion volume (mL) | 200 |
| `CrossMatchTime` | Cross-match completion time | 2024/3/15 9:00 |
| `IssueTime` | Blood bank issue time | 2024/3/15 10:00 |
| `InfusionStartTime` | Infusion start time | 2024/3/15 11:00 |
| `InfusionEndTime` | Infusion completion time | 2024/3/15 14:00 |
| `TransfusionReaction` | Presence of transfusion reaction | None |

Sample files:

- `data/sample-normal.csv` - Normal transfusion flow
- `data/sample-risky.csv` - Transfusion record with risks (timeout before infusion, blood bag approaching expiration date)
- `data/sample-multi-bag.csv` - Multi-bag blood for the same patient (requires batch processing)

## Report Output

The generated report contains:

1. **Blood Profile Card** - Basic info such as bag number, blood type, blood component, etc.
2. **Event Timeline** - Complete flow: cross-match → issue → infusion → completion
3. **Risk Summary** - Detected risks and recommendations
4. **Blood Narrative** - LLM-generated blood first-person story

### Sample Report Output (Simplified)

```markdown
# 🩸 Blood Journey Narrative Report

## Blood Profile Card

| Item | Content |
|------|------|
| Bag No | B20240315001 |
| Blood Type | A Type Rh Positive |
| Blood Component | Red Blood Cell Suspension |
| Volume | 200 mL |
| Collection Date | 2024-03-10 |
| Expiration Date | 2024-04-10 |
| Patient | Zhang San (Cardiac Surgery Bed 15) |

## Event Timeline

| Time | Event | Participant | Notes |
|------|------|--------|------|
| 09:00 | Cross-match Complete | Transfusion Dept - Dr. Li | Cross-match compatible |
| 10:00 | Blood Issued | Blood Bank - Nurse Wang | Cold chain transport |
| 11:00 | Infusion Start | Ward - Nurse Zhao | Patient comfortable |
| 14:00 | Infusion Complete | Ward - Nurse Zhao | Smooth infusion |

## Risk Detection Results

| Risk Type | Severity | Description | Recommendation |
|----------|----------|------|------|
| (None) | - | No obvious risks detected | Continue observation |

## 🩸 My Journey

> I am a 200mL red blood cell suspension from Type A blood bank, numbered B20240315001.
> After strict cross-matching, I reached an understanding with Zhang San's body.
> From the blood bank to the ward, I waited two hours...
> In the end, I completed my mission smoothly, bringing vital energy to the patient.

---
*Report generated: 2024-03-15 15:30*
```

### JSON Output Format

Use `--format json` parameter to output structured JSON report for integration with other systems:

```bash
blood-journey-storyteller --input data/sample-normal.csv --format json --output report.json
```

JSON report contains the following fields:

| Field | Description |
|------|------|
| `metadata` | Report metadata (recordId, generatedAt, patientName, patientId, bagNo, bloodType) |
| `bloodProduct` | Blood product info (bag number, blood type, Rh type, blood component, collection date, expiration date, volume) |
| `patient` | Patient info (patient ID, name, department, bed number, diagnosis, weight) |
| `story` | Blood narrative text |
| `timeline` | Event timeline array (event type, occurrence time, participant, notes, duration) |
| `risks` | Risk list (risk type, severity, description, recommendation) |

During batch processing, JSON output contains `summary` and `records` arrays.

## FAQ

**Q: "CSV file not found" error?**
Please ensure `--input` parameter uses the **full path** or **correct relative path relative to current directory**. For example:
```bash
# Full path
blood-journey-storyteller --input C:\data\sample-normal.csv

# Relative path (run from project root)
blood-journey-storyteller --input data/sample-normal.csv
```

**Q: API call failed?**
1. Ensure `OPENAI_API_KEY` in `.env` file is correctly filled
2. Or pass directly via `--api-key` parameter: `--api-key sk-xxxx`
3. Check network connection is normal

**Q: CSV validation error?**
Check if CSV file contains all **required fields**: PatientID, PatientName, BagNo, BloodType, CrossMatchTime, InfusionStartTime, InfusionEndTime. Use `--verbose` to see detailed errors:
```bash
blood-journey-storyteller --input data/sample-normal.csv --verbose
```

**Q: How to view help?**
```bash
blood-journey-storyteller --help
```

**Q: How to view version?**
```bash
blood-journey-storyteller --version
```

**Q: Batch process multiple CSVs?**
Put multiple CSVs in the same directory and use `--input <directory path>` for batch processing:
```bash
blood-journey-storyteller --input ./data --output ./reports --format markdown
```
Batch processing generates a summary report and independent reports for each record.

**Q: Which LLM models are supported?**
Supports all OpenAI compatible interface models. Default is `gpt-4o-mini`, other models can be specified via `--model` parameter (e.g., `gpt-4o`, `claude-3-sonnet`, etc.).

**Q: Can reports be saved to file?**
Use `--output <file path>` parameter to save to file; if not specified, output goes to console. JSON format requires `--format json` parameter.

## License

MIT

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
